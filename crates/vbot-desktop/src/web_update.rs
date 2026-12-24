//! Web bundle channel: updates only the front-end (`webview/`) without replacing the installer.
//!
//! Tauri-independent on purpose, so it can be unit-tested without WebView libraries. The network
//! download lives in `update_service.rs`; everything that touches the disk or verifies content is here.
//!
//! Layout under `<app_data_dir>/web/`:
//! ```text
//! current.json        state: active version, previous version, pending flag, launch attempts, bad versions
//! <version>/          an unpacked bundle (index.html, assets/..., manifest.json)
//! <version>.staging/  a bundle being unpacked; removed on the next launch
//! ```
//! The signed `manifest.json` inside the zip is the authority (version, `shellFingerprint`, per-file sha256).
//! `web.json` is only a hint about whether a download is worthwhile.

use anyhow::{anyhow, bail, ensure, Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};

// Fingerprint of the API surface this shell offers to the front-end (`/api/desktop/*` routes, Tauri
// capabilities, `app.security`), computed by `build.rs`. A bundle is only usable by a shell with the
// same fingerprint as the one it was built against; any surface change makes a full-installer release.
include!(concat!(env!("OUT_DIR"), "/shell_fingerprint.rs"));

pub const MANIFEST_NAME: &str = "manifest.json";
const STATE_NAME: &str = "current.json";
/// A launch that does not reach `web-ready` this many times in a row is rolled back.
const MAX_PENDING_ATTEMPTS: u32 = 2;

/// Download cap for the zip, and unpack caps (zip bomb guard).
pub const MAX_ZIP_BYTES: u64 = 256 * 1024 * 1024;
const MAX_FILES: usize = 20_000;
const MAX_UNPACKED_BYTES: u64 = 512 * 1024 * 1024;

/// `web.json`: a rolling file that always describes the newest bundle. Untrusted.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebJson {
    pub version: String,
    #[serde(default)]
    pub notes: String,
    pub url: String,
    /// Contents of `web-<version>.zip.sig` (base64 of the minisign signature file).
    pub signature: String,
    /// Fingerprint of the shell API surface the bundle was built against.
    pub shell_fingerprint: String,
}

/// `manifest.json` inside the zip. Covered by the zip signature.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub version: String,
    pub shell_fingerprint: String,
    /// relative path (forward slashes) -> lowercase hex sha256; `manifest.json` itself is not listed.
    pub files: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(default)]
pub struct State {
    pub version: Option<String>,
    pub previous: Option<String>,
    /// The active version has not reported `web-ready` yet.
    pub pending: bool,
    /// Launches since `pending` was set.
    pub attempts: u32,
    /// Versions that were rolled back; never installed again.
    pub bad: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Decision {
    Update,
    Skip(&'static str),
}

/// Result of the startup step: which directory to serve and what happened on the way.
#[derive(Debug, Default)]
pub struct Launch {
    /// Verified bundle directory, or `None` to serve the built-in front-end.
    pub dir: Option<PathBuf>,
    pub version: Option<String>,
    /// The bundle is new and must report `web-ready` (a watchdog should be armed).
    pub pending: bool,
    /// Set when this launch rolled a bundle back.
    pub rolled_back: Option<String>,
}

/// Windows refuses to rename a directory (or replace a file) while anything holds a handle inside
/// it, and antivirus scanners briefly do that to freshly written files. Retry for a couple of seconds.
fn rename_with_retry(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut attempt = 0;
    loop {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(error) if attempt >= 30 => return Err(error),
            Err(_) => {
                attempt += 1;
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
        }
    }
}

pub fn web_root(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("web")
}

fn strict_version(s: &str) -> Result<Version> {
    Version::parse(s).with_context(|| format!("invalid version `{s}`"))
}

/// Shell and installed versions may carry a leading `v`.
fn loose_version(s: &str) -> Result<Version> {
    strict_version(s.trim().trim_start_matches('v'))
}

/// `max(shell, active web bundle)`: what the user is effectively running.
pub fn effective_version(shell: &str, web: Option<&str>) -> String {
    match (loose_version(shell), web.and_then(|w| loose_version(w).ok())) {
        (Ok(s), Some(w)) if w > s => w.to_string(),
        _ => shell.trim_start_matches('v').to_string(),
    }
}

pub fn sha256_hex(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

/// Is `web` worth downloading for a client running `effective` on a shell with this `fingerprint`?
pub fn decide(web: &WebJson, effective: &str, state: &State, fingerprint: &str) -> Decision {
    let (Ok(candidate), Ok(current)) = (strict_version(&web.version), loose_version(effective)) else {
        return Decision::Skip("bad_version");
    };
    if state.bad.contains(&web.version) {
        return Decision::Skip("rolled_back_before");
    }
    if web.shell_fingerprint != fingerprint {
        return Decision::Skip("shell_fingerprint");
    }
    if candidate <= current {
        return Decision::Skip("up_to_date");
    }
    Decision::Update
}

/// Which update path to take for one check.
#[derive(Debug, PartialEq, Eq)]
pub enum Channel {
    /// Nothing to do.
    None,
    /// Download and run the full installer.
    Installer,
    /// Swap in the front-end bundle only.
    Web,
}

/// Every release ships both an installer and a bundle, so a check usually sees both. `web` is only
/// `Some` when `decide` accepted it: same shell fingerprint (the shell is unchanged, so the bundle is
/// exactly what the installer would deliver) and newer than `effective`.
///
/// * an installer that is not newer than `effective` is moot: the user already has that release's
///   front-end and, by the fingerprint, an equivalent shell;
/// * otherwise the bundle wins when it is at least as new as the installer; an older bundle (its
///   release failed to publish one) cannot stand in for the installer.
pub fn choose_channel(installer: Option<&str>, web: Option<&str>, effective: &str) -> Channel {
    let effective = loose_version(effective).ok();
    let installer_version = installer.and_then(|v| loose_version(v).ok());
    let installer_needed = installer.is_some()
        && match (&installer_version, &effective) {
            (Some(i), Some(e)) => i > e,
            _ => true, // cannot compare: let the installer path decide
        };
    let web = web.and_then(|v| strict_version(v).ok());
    if !installer_needed {
        return if web.is_some() { Channel::Web } else { Channel::None };
    }
    match (installer_version, web) {
        (Some(i), Some(w)) if w >= i => Channel::Web,
        _ => Channel::Installer,
    }
}

// ── state file ────────────────────────────────────────────────────────────────

pub fn read_state(root: &Path) -> State {
    fs::read(root.join(STATE_NAME))
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default()
}

/// Atomic: write a temp file, then rename over `current.json`.
pub fn write_state(root: &Path, state: &State) -> Result<()> {
    fs::create_dir_all(root)?;
    let tmp = root.join(format!("{STATE_NAME}.tmp"));
    fs::write(&tmp, serde_json::to_vec_pretty(state)?)?;
    rename_with_retry(&tmp, &root.join(STATE_NAME))?;
    Ok(())
}

pub fn is_pending(root: &Path) -> bool {
    read_state(root).pending
}

// ── verification ──────────────────────────────────────────────────────────────

/// Verifies `data` against a Tauri-style minisign signature. Both the public key (from
/// `plugins.updater.pubkey`) and the signature are base64 of the minisign text files.
pub fn verify_signature(pubkey_b64: &str, signature_b64: &str, data: &[u8]) -> Result<()> {
    let decode = |what: &str, b64: &str| -> Result<String> {
        let raw = BASE64_STD.decode(b64.trim()).map_err(|e| anyhow!("signature: bad {what} encoding: {e}"))?;
        String::from_utf8(raw).map_err(|_| anyhow!("signature: {what} is not valid UTF-8"))
    };
    let key = minisign_verify::PublicKey::decode(&decode("public key", pubkey_b64)?)
        .map_err(|e| anyhow!("signature: bad public key: {e}"))?;
    let sig = minisign_verify::Signature::decode(&decode("signature", signature_b64)?)
        .map_err(|e| anyhow!("signature: bad signature: {e}"))?;
    key.verify(data, &sig, true).map_err(|e| anyhow!("signature verification failed: {e}"))
}

/// A manifest key must be a plain relative path: no `..`, no root, no drive, no backslash.
fn safe_relative(rel: &str) -> Result<PathBuf> {
    ensure!(!rel.is_empty() && !rel.contains('\\') && !rel.contains(':'), "unsafe path `{rel}`");
    let path = PathBuf::from(rel);
    ensure!(path.components().all(|c| matches!(c, Component::Normal(_))), "unsafe path `{rel}`");
    Ok(path)
}

/// Reads `manifest.json` and checks that every listed file exists with the expected hash.
pub fn verify_dir(dir: &Path) -> Result<Manifest> {
    let manifest: Manifest = serde_json::from_slice(&fs::read(dir.join(MANIFEST_NAME)).context("manifest.json missing")?)
        .context("manifest.json is not valid")?;
    ensure!(manifest.files.contains_key("index.html"), "manifest does not list index.html");
    for (rel, expected) in &manifest.files {
        let data = fs::read(dir.join(safe_relative(rel)?)).with_context(|| format!("missing file `{rel}`"))?;
        ensure!(sha256_hex(&data).eq_ignore_ascii_case(expected), "hash mismatch for `{rel}`");
    }
    Ok(manifest)
}

// ── unpacking ─────────────────────────────────────────────────────────────────

pub fn extract_zip(bytes: &[u8], dest: &Path) -> Result<()> {
    extract_zip_with_limits(bytes, dest, MAX_FILES, MAX_UNPACKED_BYTES)
}

/// Unpacks into `dest`; rejects traversal, absolute paths, symlinks and oversized archives.
pub fn extract_zip_with_limits(bytes: &[u8], dest: &Path, max_files: usize, max_bytes: u64) -> Result<()> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).context("not a valid zip")?;
    ensure!(archive.len() <= max_files, "zip has too many entries ({})", archive.len());
    let mut written_total = 0u64;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let name = entry.name().map(|n| n.into_owned()).unwrap_or_else(|_| "<invalid name>".into());
        let Some(rel) = entry.enclosed_name() else {
            bail!("unsafe path in zip: `{name}`");
        };
        if entry.unix_mode().is_some_and(|mode| mode & 0o170000 == 0o120000) {
            bail!("symlink in zip: `{name}`");
        }
        let out = dest.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&out)?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent)?;
        }
        // Count what is really written, not what the header claims.
        let allowed = max_bytes - written_total;
        let mut file = fs::File::create(&out)?;
        let n = std::io::copy(&mut (&mut entry).take(allowed + 1), &mut file)?;
        ensure!(n <= allowed, "zip unpacks to more than {max_bytes} bytes");
        written_total += n;
    }
    Ok(())
}

/// Verifies and unpacks a downloaded zip into `<root>/<version>/`. Nothing is activated yet;
/// on any failure the staging directory is removed and `current.json` stays untouched.
pub fn stage_bundle(
    root: &Path,
    web: &WebJson,
    zip: &[u8],
    pubkey_b64: &str,
    effective: &str,
    fingerprint: &str,
) -> Result<()> {
    let version = strict_version(&web.version)?;
    verify_signature(pubkey_b64, &web.signature, zip)?;

    fs::create_dir_all(root)?;
    let staging = root.join(format!("{}.staging", web.version));
    if staging.exists() {
        fs::remove_dir_all(&staging)?;
    }
    fs::create_dir_all(&staging)?;

    let checked = (|| -> Result<()> {
        extract_zip(zip, &staging)?;
        let manifest = verify_dir(&staging)?;
        ensure!(manifest.version == web.version, "bundle version {} does not match announced {}", manifest.version, web.version);
        ensure!(version > loose_version(effective)?, "bundle {} is not newer than {effective}", web.version);
        ensure!(
            manifest.shell_fingerprint == fingerprint,
            "bundle was built for shell API {} but this shell is {fingerprint}",
            manifest.shell_fingerprint
        );
        Ok(())
    })();
    if let Err(error) = checked {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }

    let target = root.join(&web.version);
    if target.exists() {
        fs::remove_dir_all(&target)?;
    }
    rename_with_retry(&staging, &target)?;
    Ok(())
}

// ── activation, launch, rollback ──────────────────────────────────────────────

/// Makes a staged bundle the active one at the next launch (atomic pointer write).
pub fn install(root: &Path, version: &str) -> Result<()> {
    strict_version(version)?;
    ensure!(root.join(version).join("index.html").is_file(), "bundle {version} is not staged");
    let mut state = read_state(root);
    if state.version.as_deref() != Some(version) {
        state.previous = state.version.take();
    }
    state.version = Some(version.to_string());
    state.pending = true;
    state.attempts = 0;
    write_state(root, &state)
}

/// Marks the active bundle good and drops everything except it and its predecessor.
pub fn mark_ready(root: &Path) -> Result<()> {
    let mut state = read_state(root);
    state.pending = false;
    state.attempts = 0;
    write_state(root, &state)?;
    prune(root, &state);
    Ok(())
}

/// Drops the active bundle: it joins the blacklist and `previous` becomes active (or the built-in
/// front-end when there is none). Returns a message for `update.log` / the About page.
pub fn rollback(root: &Path, reason: &str) -> Option<String> {
    let mut state = read_state(root);
    let bad = state.version.take()?;
    state.bad.push(bad.clone());
    state.version = state.previous.take();
    state.pending = false;
    state.attempts = 0;
    let _ = write_state(root, &state);
    Some(format!("front-end {bad} was rolled back: {reason}"))
}

fn prune(root: &Path, state: &State) {
    let keep: Vec<&str> = [state.version.as_deref(), state.previous.as_deref()].into_iter().flatten().collect();
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.path().is_dir() && !keep.contains(&name.as_str()) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

fn remove_staging(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        if entry.file_name().to_string_lossy().ends_with(".staging") {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

fn valid_active(root: &Path, version: &str, fingerprint: &str) -> Option<PathBuf> {
    let dir = root.join(version);
    let manifest = verify_dir(&dir).ok()?;
    (manifest.version == version && manifest.shell_fingerprint == fingerprint).then_some(dir)
}

/// Startup step. Cleans up, applies the crash-count rollback, and returns the directory to serve.
/// `shell_version` is the installed shell: once it is at least as new as the cached bundle, the
/// built-in front-end is as new and the cache is dropped.
pub fn begin_launch(root: &Path, shell_version: &str, fingerprint: &str) -> Launch {
    let mut launch = Launch::default();
    if !root.exists() {
        return launch;
    }
    remove_staging(root);
    let mut state = read_state(root);

    if let (Some(web), Ok(shell)) = (&state.version, loose_version(shell_version)) {
        if loose_version(web).map_or(true, |w| shell >= w) {
            let _ = fs::remove_dir_all(root);
            return launch;
        }
    }

    if state.version.is_some() && state.pending {
        state.attempts += 1;
        if state.attempts >= MAX_PENDING_ATTEMPTS {
            launch.rolled_back = rollback(root, "it did not become ready after repeated launches");
            state = read_state(root);
        } else {
            let _ = write_state(root, &state);
        }
    }

    // A tampered, damaged or too-new bundle is skipped: fall back to the predecessor, then built-in.
    while let Some(version) = state.version.clone() {
        if let Some(dir) = valid_active(root, &version, fingerprint) {
            launch.dir = Some(dir);
            launch.pending = state.pending;
            launch.version = Some(version);
            break;
        }
        let message = rollback(root, "its files failed verification");
        launch.rolled_back = launch.rolled_back.take().or(message);
        state = read_state(root);
    }
    prune(root, &state);
    launch
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    struct Signer {
        pubkey: String,
        pair: minisign::KeyPair,
    }

    impl Signer {
        fn new() -> Self {
            let pair = minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519).unwrap();
            let pubkey = BASE64_STD.encode(pair.pk.to_box().unwrap().to_string());
            Self { pubkey, pair }
        }
        fn sign(&self, data: &[u8]) -> String {
            let sig = minisign::sign(Some(&self.pair.pk), &self.pair.sk, Cursor::new(data), Some("trusted"), Some("untrusted")).unwrap();
            BASE64_STD.encode(sig.to_string())
        }
    }

    fn zip_of(entries: &[(&str, Vec<u8>)]) -> Vec<u8> {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        for (name, data) in entries {
            writer.start_file(*name, options).unwrap();
            writer.write_all(data).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    fn bundle(version: &str, shell_fingerprint: &str, files: &[(&str, &str)]) -> Vec<u8> {
        let manifest = Manifest {
            version: version.into(),
            shell_fingerprint: shell_fingerprint.into(),
            files: files.iter().map(|(n, c)| (n.to_string(), sha256_hex(c.as_bytes()))).collect(),
        };
        let mut entries: Vec<(&str, Vec<u8>)> = files.iter().map(|(n, c)| (*n, c.as_bytes().to_vec())).collect();
        entries.push((MANIFEST_NAME, serde_json::to_vec(&manifest).unwrap()));
        zip_of(&entries)
    }

    fn web_json(signer: &Signer, version: &str, shell_fingerprint: &str, zip: &[u8]) -> WebJson {
        WebJson { version: version.into(), notes: String::new(), url: String::new(), signature: signer.sign(zip), shell_fingerprint: shell_fingerprint.into() }
    }

    const FP: &str = "aaaaaaaaaaaaaaaa";
    const OTHER_FP: &str = "bbbbbbbbbbbbbbbb";

    const FILES: &[(&str, &str)] = &[("index.html", "<html>v</html>"), ("assets/a.js", "console.log(1)")];

    fn stage(root: &Path, signer: &Signer, version: &str) {
        let zip = bundle(version, FP, FILES);
        stage_bundle(root, &web_json(signer, version, FP, &zip), &zip, &signer.pubkey, "1.0.0", FP).unwrap();
    }

    #[test]
    fn shell_fingerprint_is_generated_by_build_rs() {
        assert_eq!(SHELL_FINGERPRINT.len(), 16);
        assert!(SHELL_FINGERPRINT.bytes().all(|b| b.is_ascii_hexdigit()));
    }

    #[test]
    fn stages_verified_bundle() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        let zip = bundle("1.0.1", FP, FILES);
        stage_bundle(dir.path(), &web_json(&signer, "1.0.1", FP, &zip), &zip, &signer.pubkey, "1.0.0", FP).unwrap();
        assert_eq!(fs::read_to_string(dir.path().join("1.0.1/assets/a.js")).unwrap(), "console.log(1)");
        assert!(!dir.path().join("1.0.1.staging").exists());
    }

    #[test]
    fn rejects_tampered_zip_and_foreign_signer() {
        let (dir, signer, other) = (tempfile::tempdir().unwrap(), Signer::new(), Signer::new());
        let zip = bundle("1.0.1", FP, FILES);
        let web = web_json(&signer, "1.0.1", FP, &zip);
        let mut tampered = zip.clone();
        let last = tampered.len() / 2;
        tampered[last] ^= 0xff;
        let err = stage_bundle(dir.path(), &web, &tampered, &signer.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("signature"), "{err}");
        let err = stage_bundle(dir.path(), &web, &zip, &other.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("signature"), "{err}");
        assert!(!dir.path().join("1.0.1").exists() && !dir.path().join("1.0.1.staging").exists());
    }

    #[test]
    fn rejects_replayed_downgrade_wrong_version_and_other_shell() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        // An old signed zip announced under a newer version.
        let old = bundle("1.0.0", FP, FILES);
        let err = stage_bundle(dir.path(), &web_json(&signer, "1.0.5", FP, &old), &old, &signer.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("does not match"), "{err}");
        // Not newer than what is running.
        let same = bundle("1.0.1", FP, FILES);
        let err = stage_bundle(dir.path(), &web_json(&signer, "1.0.1", FP, &same), &same, &signer.pubkey, "1.0.1", FP).unwrap_err().to_string();
        assert!(err.contains("not newer"), "{err}");
        // web.json claims a low shellApi but the signed manifest needs a higher one.
        let needs = bundle("1.0.2", OTHER_FP, FILES);
        let err = stage_bundle(dir.path(), &web_json(&signer, "1.0.2", FP, &needs), &needs, &signer.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("shell API"), "{err}");
        assert!(fs::read_dir(dir.path()).unwrap().next().is_none(), "failed staging must leave nothing behind");
    }

    #[test]
    fn rejects_hash_mismatch_and_missing_index() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        let manifest = Manifest {
            version: "1.0.1".into(),
            shell_fingerprint: FP.into(),
            files: BTreeMap::from([("index.html".to_string(), sha256_hex(b"expected"))]),
        };
        let zip = zip_of(&[("index.html", b"actual".to_vec()), (MANIFEST_NAME, serde_json::to_vec(&manifest).unwrap())]);
        let err = stage_bundle(dir.path(), &web_json(&signer, "1.0.1", FP, &zip), &zip, &signer.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("hash mismatch"), "{err}");

        let no_index = bundle("1.0.2", FP, &[("assets/a.js", "x")]);
        let err = stage_bundle(dir.path(), &web_json(&signer, "1.0.2", FP, &no_index), &no_index, &signer.pubkey, "1.0.0", FP).unwrap_err().to_string();
        assert!(err.contains("index.html"), "{err}");
    }

    #[test]
    fn extract_rejects_traversal_and_oversize() {
        let dir = tempfile::tempdir().unwrap();
        let evil = zip_of(&[("../evil.txt", b"x".to_vec())]);
        assert!(extract_zip(&evil, &dir.path().join("out")).is_err());
        assert!(!dir.path().join("evil.txt").exists());

        let big = zip_of(&[("a", vec![0u8; 100]), ("b", vec![0u8; 100])]);
        assert!(extract_zip_with_limits(&big, &dir.path().join("o1"), 10, 150).is_err());
        assert!(extract_zip_with_limits(&big, &dir.path().join("o2"), 1, 1000).is_err());
        assert!(extract_zip_with_limits(&big, &dir.path().join("o3"), 10, 1000).is_ok());
    }

    #[test]
    fn manifest_paths_must_be_plain_relative() {
        for bad in ["../x", "/etc/passwd", "a/../b", "C:\\x", "a\\b", ""] {
            assert!(safe_relative(bad).is_err(), "{bad}");
        }
        assert!(safe_relative("assets/a.js").is_ok());
    }

    #[test]
    fn decide_covers_each_skip_reason() {
        let web = |v: &str, fp: &str| WebJson { version: v.into(), notes: String::new(), url: String::new(), signature: String::new(), shell_fingerprint: fp.into() };
        let state = State { bad: vec!["1.0.9".into()], ..State::default() };
        assert_eq!(decide(&web("1.0.2", FP), "1.0.1", &state, FP), Decision::Update);
        assert_eq!(decide(&web("1.0.1", FP), "1.0.1", &state, FP), Decision::Skip("up_to_date"));
        assert_eq!(decide(&web("1.0.0", FP), "1.0.1", &state, FP), Decision::Skip("up_to_date"));
        assert_eq!(decide(&web("1.0.2", OTHER_FP), "1.0.1", &state, FP), Decision::Skip("shell_fingerprint"));
        assert_eq!(decide(&web("1.0.9", FP), "1.0.1", &state, FP), Decision::Skip("rolled_back_before"));
        assert_eq!(decide(&web("v1.0.2", FP), "1.0.1", &state, FP), Decision::Skip("bad_version"));
    }

    #[test]
    fn channel_choice_for_releases_that_ship_both() {
        use Channel::{Installer, Web};
        let nothing = Channel::None;
        // Shell unchanged: the bundle of the same release replaces the installer.
        assert_eq!(choose_channel(Some("1.4.3"), Some("1.4.3"), "1.4.2"), Web);
        assert_eq!(choose_channel(None, Some("1.4.3"), "1.4.2"), Web);
        // Shell changed in 1.4.3 (the bundle is rejected by `decide`, so there is none): installer.
        assert_eq!(choose_channel(Some("1.4.3"), None, "1.4.2"), Installer);
        // The release's bundle is missing; an older bundle must not stand in for the installer.
        assert_eq!(choose_channel(Some("1.4.3"), Some("1.4.2"), "1.4.1"), Installer);
        // A newer bundle than the installer (a web-only release after it) is enough.
        assert_eq!(choose_channel(Some("1.4.3"), Some("1.4.4"), "1.4.2"), Web);
        // Already running that release's front-end: neither prompt again.
        assert_eq!(choose_channel(Some("1.4.3"), None, "1.4.3"), nothing);
        assert_eq!(choose_channel(None, None, "1.4.3"), nothing);
        // Unparsable installer version: fall back to the installer path.
        assert_eq!(choose_channel(Some("garbage"), Some("1.4.3"), "1.4.2"), Installer);
    }

    /// The fingerprint covers the whole shell build, so it must not depend on this release's version.
    #[test]
    fn shell_fingerprint_ignores_version_bumps() {
        let manifest = include_str!("../Cargo.toml");
        assert!(manifest.contains("version.workspace = true"), "the crate version must come from the workspace, which build.rs strips");
    }

    #[test]
    fn effective_version_is_the_newer_of_shell_and_web() {
        assert_eq!(effective_version("1.4.2", None), "1.4.2");
        assert_eq!(effective_version("1.4.2", Some("1.4.3")), "1.4.3");
        assert_eq!(effective_version("1.5.0", Some("1.4.3")), "1.5.0");
        assert_eq!(effective_version("v1.4.2", None), "1.4.2");
    }

    #[test]
    fn installed_bundle_is_served_then_confirmed() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        stage(dir.path(), &signer, "1.0.1");
        install(dir.path(), "1.0.1").unwrap();

        let launch = begin_launch(dir.path(), "1.0.0", FP);
        assert_eq!(launch.dir, Some(dir.path().join("1.0.1")));
        assert!(launch.pending && launch.rolled_back.is_none());
        assert_eq!(read_state(dir.path()).attempts, 1);

        mark_ready(dir.path()).unwrap();
        assert_eq!(read_state(dir.path()), State { version: Some("1.0.1".into()), ..State::default() });
        assert!(!begin_launch(dir.path(), "1.0.0", FP).pending);
    }

    #[test]
    fn repeated_unconfirmed_launches_roll_back_to_previous_then_builtin() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        stage(dir.path(), &signer, "1.0.1");
        install(dir.path(), "1.0.1").unwrap();
        begin_launch(dir.path(), "1.0.0", FP);
        mark_ready(dir.path()).unwrap();

        stage(dir.path(), &signer, "1.0.2");
        install(dir.path(), "1.0.2").unwrap();
        assert_eq!(read_state(dir.path()).previous.as_deref(), Some("1.0.1"));
        assert!(begin_launch(dir.path(), "1.0.0", FP).rolled_back.is_none()); // attempt 1
        let launch = begin_launch(dir.path(), "1.0.0", FP); // attempt 2: it never became ready
        assert!(launch.rolled_back.unwrap().contains("1.0.2"));
        assert_eq!(launch.dir, Some(dir.path().join("1.0.1")));
        assert_eq!(read_state(dir.path()).bad, vec!["1.0.2".to_string()]);

        // Rolling back the last one leaves only the built-in front-end.
        assert!(rollback(dir.path(), "white screen").is_some());
        let launch = begin_launch(dir.path(), "1.0.0", FP);
        assert!(launch.dir.is_none() && launch.version.is_none());
    }

    #[test]
    fn tampered_bundle_falls_back() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        stage(dir.path(), &signer, "1.0.1");
        install(dir.path(), "1.0.1").unwrap();
        mark_ready(dir.path()).unwrap();
        fs::write(dir.path().join("1.0.1/assets/a.js"), "evil()").unwrap();
        let launch = begin_launch(dir.path(), "1.0.0", FP);
        assert!(launch.dir.is_none());
        assert!(launch.rolled_back.unwrap().contains("verification"));
    }

    #[test]
    fn newer_shell_drops_the_cache_and_staging_is_cleaned() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        stage(dir.path(), &signer, "1.0.1");
        install(dir.path(), "1.0.1").unwrap();
        mark_ready(dir.path()).unwrap();
        fs::create_dir_all(dir.path().join("1.0.9.staging")).unwrap();

        assert!(begin_launch(dir.path(), "1.0.1", FP).dir.is_none()); // shell caught up
        assert!(!dir.path().exists());

        stage(dir.path(), &signer, "1.0.3");
        fs::create_dir_all(dir.path().join("1.0.4.staging")).unwrap();
        install(dir.path(), "1.0.3").unwrap();
        let launch = begin_launch(dir.path(), "1.0.0", FP);
        assert_eq!(launch.version.as_deref(), Some("1.0.3"));
        assert!(!dir.path().join("1.0.4.staging").exists());
    }

    #[test]
    fn mark_ready_keeps_only_current_and_previous() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        for v in ["1.0.1", "1.0.2", "1.0.3"] {
            stage(dir.path(), &signer, v);
            install(dir.path(), v).unwrap();
        }
        mark_ready(dir.path()).unwrap();
        assert!(!dir.path().join("1.0.1").exists());
        assert!(dir.path().join("1.0.2").exists() && dir.path().join("1.0.3").exists());
    }

    #[test]
    fn bundle_needing_a_newer_shell_is_not_served() {
        let (dir, signer) = (tempfile::tempdir().unwrap(), Signer::new());
        let zip = bundle("1.0.1", OTHER_FP, FILES);
        stage_bundle(dir.path(), &web_json(&signer, "1.0.1", OTHER_FP, &zip), &zip, &signer.pubkey, "1.0.0", OTHER_FP).unwrap();
        install(dir.path(), "1.0.1").unwrap();
        assert!(begin_launch(dir.path(), "1.0.0", FP).dir.is_none());
    }
}
