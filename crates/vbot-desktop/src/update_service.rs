//! Real `UpdateController` backed by `tauri-plugin-updater` (Windows NSIS / macOS `.app`).

use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};
use vbot_desktop::update::{
    classify_chain, ensure_install_target, take_notes, PendingNotes, UpdateController, UpdateError, UpdateProgress, UpdateState,
};

pub const UPDATE_CHECK_INTERVAL: Duration = Duration::from_secs(60 * 60);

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
    auto_update: bool,
    pending_notes: Option<PendingNotes>,
}

pub struct TauriUpdateController {
    app: AppHandle,
    inner: Mutex<Inner>,
    prefs_file: Option<PathBuf>,
    log_file: Option<PathBuf>,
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
    pub fn new(app: AppHandle) -> Arc<Self> {
        let prefs_file = app.path().app_data_dir().ok().map(|d| d.join("update-prefs.json"));
        let log_file = app.path().app_log_dir().ok().map(|d| d.join("update.log"));
        let prefs: serde_json::Value = prefs_file
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let inner = Inner {
            status: "idle".into(),
            auto_update: prefs["autoUpdate"].as_bool().unwrap_or(true),
            last_error: prefs["lastUpdateError"].as_str().map(str::to_string),
            last_error_kind: prefs["lastUpdateErrorKind"].as_str().map(str::to_string),
            pending_notes: serde_json::from_value(prefs["pendingNotes"].clone()).ok(),
            ..Default::default()
        };
        Arc::new(Self { app, inner: Mutex::new(inner), prefs_file, log_file })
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
    /// failure is kept: the app restarts after it, and the About page must still show the reason.
    fn clear_error(&self, g: &mut Inner, force: bool) {
        if g.last_error.is_some() && (force || g.last_error_kind.as_deref() != Some("install")) {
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
            Ok(None) => {
                self.log(&format!("check[{source}]: up to date"));
                let mut g = self.inner.lock().unwrap();
                self.clear_error(&mut g, false);
                g.status = "idle".into();
                g.new_version = None;
                g.update = None;
            }
            Ok(Some(update)) => {
                self.log(&format!("check[{source}]: new version {}", update.version));
                let auto = {
                    let mut g = self.inner.lock().unwrap();
                    self.clear_error(&mut g, false);
                    g.status = "available".into();
                    g.new_version = Some(update.version.clone());
                    g.update = Some(update);
                    g.auto_update
                };
                if auto {
                    self.run_download().await;
                }
            }
            Err(error) => self.fail(format!("check[{source}] error: {error}"), classify_chain(&error)),
        }
    }

    async fn run_download(self: &Arc<Self>) {
        let update = {
            let mut g = self.inner.lock().unwrap();
            if g.status != "available" {
                return;
            }
            let Some(update) = g.update.clone() else { return };
            g.status = "downloading".into();
            g.progress = UpdateProgress::default();
            update
        };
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

async fn tokio_sleep(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

impl UpdateController for TauriUpdateController {
    fn state(&self) -> UpdateState {
        let g = self.inner.lock().unwrap();
        UpdateState {
            supported: is_supported(),
            status: g.status.clone(),
            current_version: self.app.package_info().version.to_string(),
            new_version: g.new_version.clone(),
            notes: g.update.as_ref().and_then(|u| u.body.clone()),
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
        let claimed = take_notes(&mut g.pending_notes, &self.app.package_info().version.to_string());
        self.save_prefs(&g); // cleared before the dialog shows, so it can only show once
        claimed
    }
}
