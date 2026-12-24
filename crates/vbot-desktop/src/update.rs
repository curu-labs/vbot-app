//! Tauri-independent update contract: state snapshot, controller trait and install preflight.
//! The real controller lives in `update_service.rs` (behind the `tauri-shell` feature).

use serde::{Deserialize, Serialize};
use std::path::Path;

/// Release notes saved just before installing, shown once by the new version after the restart.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PendingNotes {
    pub version: String,
    pub notes: String,
}

/// Returns (and always clears) the pending notes if they belong to `current`. Mismatched
/// (failed install, downgrade) or blank notes are dropped, so the dialog never shows twice.
pub fn take_notes(pending: &mut Option<PendingNotes>, current: &str) -> Option<PendingNotes> {
    let p = pending.take()?;
    let same = p.version.trim_start_matches('v') == current.trim_start_matches('v');
    (same && !p.notes.trim().is_empty()).then_some(p)
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    pub supported: bool,
    /// idle | checking | available | downloading | downloaded | installing | failed
    pub status: String,
    /// What the user is effectively running: the newer of the shell and the active front-end bundle.
    pub current_version: String,
    /// Installed shell (installer) version, for diagnostics.
    pub shell_version: Option<String>,
    /// Active front-end bundle delivered by the web channel; `None` when the built-in one is used.
    pub web_version: Option<String>,
    pub new_version: Option<String>,
    /// Release notes (GitHub Release body) of `new_version`.
    pub notes: Option<String>,
    pub progress: UpdateProgress,
    /// Filled by the HTTP layer (PTY sessions + active executions).
    pub running_terminals: usize,
    pub auto_update: bool,
    /// New version not yet prompted during this run (in-memory only, see D7).
    pub should_prompt: bool,
    pub last_error: Option<String>,
    /// Stable category of `last_error` (see `classify_chain`); the UI maps it to a plain-language reason.
    pub last_error_kind: Option<String>,
}

impl UpdateState {
    pub fn unsupported() -> Self {
        Self {
            supported: false,
            status: "idle".into(),
            current_version: String::new(),
            shell_version: None,
            web_version: None,
            new_version: None,
            notes: None,
            progress: UpdateProgress::default(),
            running_terminals: 0,
            auto_update: false,
            should_prompt: false,
            last_error: None,
            last_error_kind: None,
        }
    }
}

/// Buckets a full error chain into timeout | dns | tls | signature | server | network | unknown.
/// Matches on text because reqwest hides the cause behind its source chain, and on Windows the
/// OS message may be localized, so numeric `os error` codes are matched as well.
pub fn classify_chain(chain: &str) -> &'static str {
    let s = chain.to_lowercase();
    let has = |keys: &[&str]| keys.iter().any(|k| s.contains(k));
    if has(&["valid release json", "error decoding response body"]) {
        "server" // non-2xx status, or a proxy/login page instead of the manifest
    } else if has(&["timed out", "timeout", "os error 10060", "os error 110"]) {
        "timeout"
    } else if has(&["dns error", "failed to lookup", "os error 11001", "nodename nor servname"]) {
        "dns"
    } else if has(&["certificate", "tls", "ssl", "handshake"]) {
        "tls"
    } else if has(&["signature", "minisign"]) {
        "signature"
    } else if has(&["error sending request", "connect", "connection", "network", "os error"]) {
        "network"
    } else {
        "unknown"
    }
}

#[derive(Debug, Clone)]
pub struct UpdateError {
    pub status_code: u16,
    pub code: &'static str,
    pub message: String,
}

impl UpdateError {
    pub fn conflict(code: &'static str, message: impl Into<String>) -> Self {
        Self { status_code: 409, code, message: message.into() }
    }
}

pub trait UpdateController: Send + Sync {
    fn state(&self) -> UpdateState;
    /// Starts a check in the background; ignored while busy.
    fn check(&self);
    /// Starts a download in the background; only valid in `available`.
    fn download(&self);
    /// Preflight, then `stop` the Host, install, restart. `stop` must not be called
    /// when a preflight check fails.
    fn install_and_restart(&self, stop: &dyn Fn()) -> Result<(), UpdateError>;
    fn set_auto_update(&self, on: bool);
    fn dismiss(&self, version: &str);
    /// Notes of the update just installed, once; `None` on later calls or when nothing applies.
    fn claim_release_notes(&self) -> Option<PendingNotes>;
    /// The front-end finished mounting. Confirms a freshly installed web bundle; no-op otherwise.
    fn web_ready(&self) {}
}

/// Checks that the running bundle can be replaced in place. Called before touching the Host.
pub fn ensure_install_target(exe: &Path) -> Result<(), UpdateError> {
    let text = exe.to_string_lossy();
    if cfg!(target_os = "macos") {
        let msg = "请把应用拖到「应用程序」(或移到可写目录)后再更新";
        if text.contains("/AppTranslocation/") || text.starts_with("/Volumes/") {
            return Err(UpdateError::conflict("install_target_readonly", msg));
        }
        // <dir>/VBot.app/Contents/MacOS/<bin> -> <dir>
        let parent = exe.ancestors().nth(4).unwrap_or(exe);
        if std::fs::metadata(parent).map(|m| m.permissions().readonly()).unwrap_or(true) {
            return Err(UpdateError::conflict("install_target_readonly", msg));
        }
    }
    // Windows: a protected install dir only needs UAC, which the installer handles.
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsupported_state_serializes_camel_case() {
        let v = serde_json::to_value(UpdateState::unsupported()).unwrap();
        assert_eq!(v["supported"], false);
        assert!(v.get("currentVersion").is_some());
    }

    #[test]
    fn take_notes_claims_once_for_matching_version_only() {
        let p = |v: &str, n: &str| Some(PendingNotes { version: v.into(), notes: n.into() });
        let mut pending = p("0.2.0", "- fix");
        assert_eq!(take_notes(&mut pending, "v0.2.0").unwrap().notes, "- fix");
        assert!(pending.is_none() && take_notes(&mut pending, "0.2.0").is_none());
        let mut stale = p("0.2.0", "- fix"); // install failed, still on the old version
        assert!(take_notes(&mut stale, "0.1.1").is_none() && stale.is_none());
        let mut blank = p("0.2.0", "  \n");
        assert!(take_notes(&mut blank, "0.2.0").is_none() && blank.is_none());
    }

    #[test]
    fn classify_chain_buckets_common_failures() {
        let c = |s| classify_chain(s);
        assert_eq!(c("error sending request for url (https://x): client error (Connect): tcp connect error: (os error 10060)"), "timeout");
        assert_eq!(c("error sending request for url (https://x): dns error: failed to lookup address information"), "dns");
        assert_eq!(c("error sending request for url (https://x): invalid peer certificate: UnknownIssuer"), "tls");
        assert_eq!(c("error sending request for url (https://x): connection refused (os error 10061)"), "network");
        assert_eq!(c("Could not fetch a valid release JSON from the remote"), "server");
        assert_eq!(c("something else"), "unknown");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn translocated_path_is_rejected() {
        let p = Path::new("/private/var/folders/x/AppTranslocation/ID/d/VBot.app/Contents/MacOS/vbot");
        assert_eq!(ensure_install_target(p).unwrap_err().status_code, 409);
    }
}
