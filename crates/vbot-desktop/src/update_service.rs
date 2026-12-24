//! Real `UpdateController` backed by `tauri-plugin-updater` (Windows NSIS / macOS `.app`).

use futures_util::StreamExt;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};
use vbot_desktop::update::{
    classify_chain, ensure_install_target, take_notes, PendingNotes, UpdateController, UpdateError, UpdateProgress, UpdateState,
};
use vbot_desktop::web_update::{self, Channel, Decision, Launch, WebJson, MAX_ZIP_BYTES, SHELL_FINGERPRINT};

pub const UPDATE_CHECK_INTERVAL: Duration = Duration::from_secs(60 * 60);
/// A freshly installed front-end must report `web-ready` within this time, else it is rolled back.
const WEB_READY_TIMEOUT: Duration = Duration::from_secs(30);
const DEFAULT_WEB_JSON_URL: &str = "https://github.com/curu-labs/vbot-app/releases/download/web-channel/web.json";

#[derive(Default)]
struct Inner {
    status: String,
    new_version: Option<String>,
    progress: UpdateProgress,
    last_error: Option<String>,
    last_error_kind: Option<String>,
    prompted: Option<String>,
    update: Option<Update>,
    bytes: Option<Arc<Vec<u8>>>,
    /// Set instead of `update` when the pending update is a front-end bundle (web channel).
    web: Option<WebJson>,
    /// The web bundle was downloaded, verified and unpacked.
    web_staged: bool,
    auto_update: bool,
    pending_notes: Option<PendingNotes>,
}

pub struct TauriUpdateController {
    app: AppHandle,
    inner: Mutex<Inner>,
    prefs_file: Option<PathBuf>,
    log_file: Option<PathBuf>,
    /// `<app_data_dir>/web`; `None` disables the web channel (dev builds, explicit `--web-dist`).
    web_root: Option<PathBuf>,
    /// Active front-end bundle of this run (already verified at launch).
    web_version: Option<String>,
    launch_pending: bool,
    web_ready: AtomicBool,
}

fn ensure_crypto_provider() {
    // reqwest is built with `rustls-no-provider`; tauri-plugin-updater installs `ring` only when it checks.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
}

/// `VBOT_UPDATE_URL` (local testing) points at a `latest.json`; `web.json` is looked up next to it.
fn web_json_url() -> String {
    match std::env::var("VBOT_UPDATE_URL") {
        Ok(url) => match url.rsplit_once('/') {
            Some((base, _)) => format!("{base}/web.json"),
            None => url,
        },
        Err(_) => DEFAULT_WEB_JSON_URL.to_string(),
    }
}

fn http_client() -> Result<reqwest::Client, String> {
    ensure_crypto_provider();
    reqwest::Client::builder()
        .user_agent(concat!("vbot-desktop/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(|e| error_chain(&e))
}

/// `to_string()` of a reqwest error stops at "error sending request"; the cause (timeout, DNS, TLS) is in `source()`.
fn error_chain(e: &dyn std::error::Error) -> String {
    let mut out = e.to_string();
    let mut src = e.source();
    while let Some(s) = src {
        let t = s.to_string();
        if !out.contains(&t) {
            out.push_str(": ");
            out.push_str(&t);
        }
        src = s.source();
    }
    out
}

pub fn is_supported() -> bool {
    !cfg!(debug_assertions) && cfg!(any(target_os = "windows", target_os = "macos"))
}

impl TauriUpdateController {
    pub fn new(app: AppHandle, web_root: Option<PathBuf>, launch: &Launch) -> Arc<Self> {
        let prefs_file = app.path().app_data_dir().ok().map(|d| d.join("update-prefs.json"));
        let log_file = app.path().app_log_dir().ok().map(|d| d.join("update.log"));
        let prefs: serde_json::Value = prefs_file
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let mut inner = Inner {
            status: "idle".into(),
            auto_update: prefs["autoUpdate"].as_bool().unwrap_or(true),
            last_error: prefs["lastUpdateError"].as_str().map(str::to_string),
            last_error_kind: prefs["lastUpdateErrorKind"].as_str().map(str::to_string),
            pending_notes: serde_json::from_value(prefs["pendingNotes"].clone()).ok(),
            ..Default::default()
        };
        if let Some(message) = &launch.rolled_back {
            inner.last_error = Some(message.clone());
            inner.last_error_kind = Some("web_rollback".into());
        }
        let this = Arc::new(Self {
            app,
            inner: Mutex::new(inner),
            prefs_file,
            log_file,
            web_root,
            web_version: launch.version.clone(),
            launch_pending: launch.pending,
            web_ready: AtomicBool::new(false),
        });
        if let Some(message) = &launch.rolled_back {
            this.log(message);
            this.save_prefs(&this.inner.lock().unwrap());
        }
        this
    }

    fn shell_version(&self) -> String {
        self.app.package_info().version.to_string()
    }

    /// `max(shell, active web bundle)`.
    fn effective_version(&self) -> String {
        web_update::effective_version(&self.shell_version(), self.web_version.as_deref())
    }

    fn updater_pubkey(&self) -> Option<String> {
        let config = self.app.config();
        config.plugins.0.get("updater")?.get("pubkey")?.as_str().map(str::to_string)
    }

    /// Arms the front-end watchdog: a new bundle that never calls `web-ready` is rolled back and the
    /// app restarts, so a white screen costs the user at most `WEB_READY_TIMEOUT`.
    pub fn spawn_web_watchdog(self: &Arc<Self>, stop: impl Fn() + Send + 'static) {
        if !self.launch_pending {
            return;
        }
        let this = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(WEB_READY_TIMEOUT);
            let Some(root) = &this.web_root else { return };
            if this.web_ready.load(Ordering::SeqCst) || !web_update::is_pending(root) {
                return;
            }
            let Some(message) = web_update::rollback(root, "it did not become ready in time") else { return };
            this.log(&message);
            {
                let mut g = this.inner.lock().unwrap();
                g.last_error = Some(message);
                g.last_error_kind = Some("web_rollback".into());
                this.save_prefs(&g);
            }
            stop();
            this.app.restart();
        });
    }

    /// Startup check, then one per `UPDATE_CHECK_INTERVAL`. No-op on unsupported builds.
    pub fn spawn_background_checks(self: &Arc<Self>) {
        if !is_supported() {
            return;
        }
        let this = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut source = "startup";
            loop {
                this.run_check(source).await;
                source = "timer";
                tokio_sleep(UPDATE_CHECK_INTERVAL).await;
            }
        });
    }

    fn log(&self, line: &str) {
        eprintln!("[vbot-update] {line}");
        let Some(path) = &self.log_file else { return };
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let _ = writeln!(f, "{secs} {line}");
        }
    }

    fn save_prefs(&self, inner: &Inner) {
        let Some(path) = &self.prefs_file else { return };
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let raw = serde_json::json!({
            "autoUpdate": inner.auto_update,
            "lastUpdateError": inner.last_error,
            "lastUpdateErrorKind": inner.last_error_kind,
            "pendingNotes": inner.pending_notes,
        });
        let _ = std::fs::write(path, serde_json::to_string_pretty(&raw).unwrap_or_default());
    }

    fn busy(status: &str) -> bool {
        matches!(status, "checking" | "downloading" | "installing")
    }

    fn fail(&self, message: String, kind: &str) {
        self.log(&format!("failed [{kind}]: {message}"));
        let mut g = self.inner.lock().unwrap();
        g.status = "failed".into();
        g.last_error = Some(message);
        g.last_error_kind = Some(kind.into());
        self.save_prefs(&g);
    }

    /// A check or download that works again makes an earlier network failure stale. An install
    /// failure or a front-end rollback is kept: the app restarts after it, and the About page must
    /// still show the reason.
    fn clear_error(&self, g: &mut Inner, force: bool) {
        let sticky = matches!(g.last_error_kind.as_deref(), Some("install" | "web_rollback"));
        if g.last_error.is_some() && (force || !sticky) {
            g.last_error = None;
            g.last_error_kind = None;
            self.save_prefs(g);
        }
    }

    /// Marks a check as started. `check()` calls it synchronously so the HTTP response already
    /// shows "checking" without the previous error. Returns false when a check can't start now.
    fn begin_check(&self, source: &str) -> bool {
        let mut g = self.inner.lock().unwrap();
        if Self::busy(&g.status) || g.status == "downloaded" {
            return false;
        }
        g.status = "checking".into();
        // The user retried by hand: drop the old message now, not when the new check ends.
        self.clear_error(&mut g, source == "manual");
        true
    }

    async fn run_check(self: &Arc<Self>, source: &str) {
        if self.begin_check(source) {
            self.finish_check(source).await;
        }
    }

    async fn finish_check(self: &Arc<Self>, source: &str) {
        let result = async {
            let mut builder = self.app.updater_builder();
            if let Ok(url) = std::env::var("VBOT_UPDATE_URL") {
                // Signature verification still uses the pubkey from tauri.conf.json.
                builder = builder.endpoints(vec![url.parse().map_err(|e| format!("VBOT_UPDATE_URL: {e}"))?])
                    .map_err(|e| error_chain(&e))?;
            }
            let updater = builder.build().map_err(|e| error_chain(&e))?;
            updater.check().await.map_err(|e| error_chain(&e))
        }
        .await;
        match result {
            Ok(update) => {
                // Every release ships both an installer and a front-end bundle, so look at both and take the
                // lighter path whenever it is exactly equivalent (same shell fingerprint, same or newer version).
                let web = self.check_web().await;
                let effective = self.effective_version();
                let channel = web_update::choose_channel(
                    update.as_ref().map(|u| u.version.as_str()),
                    web.as_ref().map(|w| w.version.as_str()),
                    &effective,
                );
                let auto = match (channel, update, web) {
                    (Channel::Installer, Some(update), _) => {
                        self.log(&format!("check[{source}]: new version {}", update.version));
                        let mut g = self.inner.lock().unwrap();
                        self.clear_error(&mut g, false);
                        g.status = "available".into();
                        g.new_version = Some(update.version.clone());
                        g.update = Some(update);
                        g.web = None;
                        g.web_staged = false;
                        g.auto_update
                    }
                    (Channel::Web, _, Some(web)) => {
                        self.log(&format!("check[{source}]: new front-end {} (the shell is unchanged)", web.version));
                        let mut g = self.inner.lock().unwrap();
                        self.clear_error(&mut g, false);
                        g.update = None;
                        g.bytes = None;
                        g.web_staged = false;
                        g.new_version = Some(web.version.clone());
                        g.status = "available".into();
                        g.web = Some(web);
                        g.auto_update
                    }
                    _ => {
                        self.log(&format!("check[{source}]: up to date"));
                        let mut g = self.inner.lock().unwrap();
                        self.clear_error(&mut g, false);
                        g.update = None;
                        g.bytes = None;
                        g.web_staged = false;
                        g.new_version = None;
                        g.status = "idle".into();
                        g.web = None;
                        false
                    }
                };
                if auto {
                    self.run_download().await;
                }
            }
            Err(error) => self.fail(format!("check[{source}] error: {error}"), classify_chain(&error)),
        }
    }

    /// Looks for a newer front-end bundle. Failures are only logged: the installer check just ran
    /// against the same network, and a missing `web.json` (404) simply means "no web channel yet".
    async fn check_web(&self) -> Option<WebJson> {
        let root = self.web_root.as_ref()?;
        let result: Result<WebJson, String> = async {
            let response = http_client()?
                .get(web_json_url())
                .send()
                .await
                .and_then(|r| r.error_for_status())
                .map_err(|e| error_chain(&e))?;
            let body = response.bytes().await.map_err(|e| error_chain(&e))?;
            serde_json::from_slice(&body).map_err(|e| format!("web.json: {e}"))
        }
        .await;
        let web = match result {
            Ok(web) => web,
            Err(error) => {
                self.log(&format!("web check skipped: {error}"));
                return None;
            }
        };
        let https_only = std::env::var("VBOT_UPDATE_URL").is_err();
        if https_only && !web.url.starts_with("https://") {
            self.log(&format!("web check skipped: non-https bundle url {}", web.url));
            return None;
        }
        let effective = self.effective_version();
        match web_update::decide(&web, &effective, &web_update::read_state(root), SHELL_FINGERPRINT) {
            Decision::Update => Some(web),
            Decision::Skip(reason) => {
                self.log(&format!("web {} not applicable ({reason}); running {effective}", web.version));
                None
            }
        }
    }

    /// Downloads, verifies and unpacks the zip. Nothing is activated until `install_and_restart`.
    async fn fetch_and_stage(self: &Arc<Self>, web: &WebJson) -> Result<(), String> {
        let root = self.web_root.clone().ok_or("the web channel is unavailable")?;
        let pubkey = self.updater_pubkey().ok_or("updater public key is not configured")?;
        let response = http_client()?
            .get(&web.url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| error_chain(&e))?;
        if response.content_length().is_some_and(|len| len > MAX_ZIP_BYTES) {
            return Err("front-end bundle is larger than the allowed size".into());
        }
        self.inner.lock().unwrap().progress.total = response.content_length();
        let mut stream = response.bytes_stream();
        let mut zip = Vec::new();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| error_chain(&e))?;
            zip.extend_from_slice(&chunk);
            if zip.len() as u64 > MAX_ZIP_BYTES {
                return Err("front-end bundle is larger than the allowed size".into());
            }
            self.inner.lock().unwrap().progress.downloaded = zip.len() as u64;
        }
        let (web, effective) = (web.clone(), self.effective_version());
        tauri::async_runtime::spawn_blocking(move || {
            web_update::stage_bundle(&root, &web, &zip, &pubkey, &effective, SHELL_FINGERPRINT)
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{e:#}"))
    }

    async fn run_download_web(self: &Arc<Self>, web: WebJson) {
        self.log(&format!("front-end download start {}", web.version));
        match self.fetch_and_stage(&web).await {
            Ok(()) => {
                self.log("front-end download finished");
                let mut g = self.inner.lock().unwrap();
                g.web_staged = true;
                g.status = "downloaded".into();
            }
            Err(error) => {
                self.fail(format!("download error: {error}"), classify_chain(&error));
            }
        }
    }

    async fn run_download(self: &Arc<Self>) {
        let (update, web) = {
            let mut g = self.inner.lock().unwrap();
            if g.status != "available" {
                return;
            }
            let (update, web) = (g.update.clone(), g.web.clone());
            if update.is_none() && web.is_none() {
                return;
            }
            g.status = "downloading".into();
            g.progress = UpdateProgress::default();
            (update, web)
        };
        if let Some(web) = web {
            return self.run_download_web(web).await;
        }
        let Some(update) = update else { return };
        self.log(&format!("download start {}", update.version));
        let this = self.clone();
        let result = update
            .download(
                move |chunk, total| {
                    let mut g = this.inner.lock().unwrap();
                    g.progress.downloaded += chunk as u64;
                    g.progress.total = total;
                },
                || {},
            )
            .await;
        match result {
            Ok(bytes) => {
                self.log("download finished");
                let mut g = self.inner.lock().unwrap();
                g.bytes = Some(Arc::new(bytes));
                g.status = "downloaded".into();
            }
            Err(error) => {
                let error = error_chain(&error);
                self.fail(format!("download error: {error}"), classify_chain(&error));
            }
        }
    }
}

impl TauriUpdateController {
    /// Front-end install: swap the active-bundle pointer, then restart. The installer is untouched,
    /// so no write access to the install directory is needed (`ensure_install_target` is skipped).
    fn install_web(&self, web: WebJson, stop: &dyn Fn()) -> Result<(), UpdateError> {
        let Some(root) = self.web_root.clone() else {
            return Err(UpdateError::conflict("not_downloaded", "the web channel is unavailable"));
        };
        if let Err(error) = web_update::verify_dir(&root.join(&web.version)) {
            return Err(UpdateError::conflict("not_downloaded", format!("staged front-end is not usable: {error:#}")));
        }
        {
            let mut g = self.inner.lock().unwrap();
            g.status = "installing".into();
            g.pending_notes = Some(PendingNotes { version: web.version.clone(), notes: web.notes.clone() });
            self.save_prefs(&g);
        }
        self.log("stopping host before front-end switch");
        stop(); // irreversible: any failure below must restart the whole app
        if let Err(error) = web_update::install(&root, &web.version) {
            self.inner.lock().unwrap().pending_notes = None;
            self.fail(format!("install error: {error:#}"), "install");
        } else {
            self.log(&format!("front-end {} activated", web.version));
        }
        self.app.restart()
    }
}

async fn tokio_sleep(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

impl UpdateController for TauriUpdateController {
    fn state(&self) -> UpdateState {
        let g = self.inner.lock().unwrap();
        UpdateState {
            supported: is_supported(),
            status: g.status.clone(),
            current_version: self.effective_version(),
            shell_version: Some(self.shell_version()),
            web_version: self.web_version.clone(),
            new_version: g.new_version.clone(),
            notes: g.update.as_ref().and_then(|u| u.body.clone()).or_else(|| {
                g.web.as_ref().map(|w| w.notes.clone()).filter(|n| !n.trim().is_empty())
            }),
            progress: g.progress.clone(),
            running_terminals: 0,
            auto_update: g.auto_update,
            should_prompt: g.new_version.is_some() && g.prompted != g.new_version,
            last_error: g.last_error.clone(),
            last_error_kind: g.last_error_kind.clone(),
        }
    }

    fn check(&self) {
        if !is_supported() {
            return;
        }
        // Reuse the Arc held in managed state so the async task can own it.
        if let Some(this) = self.app.try_state::<Arc<TauriUpdateController>>() {
            let this = this.inner().clone();
            if this.begin_check("manual") {
                tauri::async_runtime::spawn(async move { this.finish_check("manual").await });
            }
        }
    }

    fn download(&self) {
        if let Some(this) = self.app.try_state::<Arc<TauriUpdateController>>() {
            let this = this.inner().clone();
            tauri::async_runtime::spawn(async move { this.run_download().await });
        }
    }

    fn install_and_restart(&self, stop: &dyn Fn()) -> Result<(), UpdateError> {
        let staged_web = {
            let g = self.inner.lock().unwrap();
            if g.web_staged && g.status == "downloaded" { g.web.clone() } else { None }
        };
        if let Some(web) = staged_web {
            return self.install_web(web, stop);
        }
        // Step 0: preflight before touching the Host.
        let exe = std::env::current_exe().map_err(|e| UpdateError::conflict("exe_path", e.to_string()))?;
        if let Err(error) = ensure_install_target(&exe) {
            self.log(&format!("preflight failed: {}", error.message));
            return Err(error);
        }
        let (update, bytes) = {
            let mut g = self.inner.lock().unwrap();
            let (Some(update), Some(bytes)) = (g.update.clone(), g.bytes.clone()) else {
                return Err(UpdateError::conflict("not_downloaded", "update has not been downloaded"));
            };
            if g.status != "downloaded" {
                return Err(UpdateError::conflict("not_downloaded", "update has not been downloaded"));
            }
            g.status = "installing".into();
            // Saved before install: the new version reads it after the restart (Windows relaunches via NSIS).
            g.pending_notes = update.body.clone().map(|notes| PendingNotes { version: update.version.clone(), notes });
            self.save_prefs(&g);
            (update, bytes)
        };
        // Step 2: stop() is irreversible, so any failure below must restart the whole app.
        self.log("stopping host before install");
        stop();
        match update.install(bytes.as_slice()) {
            Ok(()) => {
                self.log("install returned ok");
                // Windows: the NSIS installer relaunches the app; calling restart would double-launch.
                #[cfg(target_os = "macos")]
                self.app.restart();
                #[allow(unreachable_code)]
                Ok(())
            }
            Err(error) => {
                self.inner.lock().unwrap().pending_notes = None; // still on the old version; fail() saves
                self.fail(format!("install error: {}", error_chain(&error)), "install");
                self.app.restart();
            }
        }
    }

    fn web_ready(&self) {
        self.web_ready.store(true, Ordering::SeqCst);
        let Some(root) = &self.web_root else { return };
        if web_update::is_pending(root) {
            match web_update::mark_ready(root) {
                Ok(()) => self.log("front-end confirmed ready"),
                Err(error) => self.log(&format!("front-end ready could not be saved: {error:#}")),
            }
        }
    }

    fn set_auto_update(&self, on: bool) {
        let mut g = self.inner.lock().unwrap();
        g.auto_update = on;
        self.save_prefs(&g);
    }

    fn dismiss(&self, version: &str) {
        self.inner.lock().unwrap().prompted = Some(version.to_string());
    }

    fn claim_release_notes(&self) -> Option<PendingNotes> {
        let mut g = self.inner.lock().unwrap();
        if g.pending_notes.is_none() {
            return None;
        }
        let claimed = take_notes(&mut g.pending_notes, &self.effective_version());
        self.save_prefs(&g); // cleared before the dialog shows, so it can only show once
        claimed
    }
}
