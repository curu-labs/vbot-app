//! Checks a packed web bundle exactly the way the desktop client would accept it.
//!
//! cargo run --locked -p vbot-desktop --example verify_web_bundle -- <web.json> <web-X.Y.Z.zip> [--expect-version X.Y.Z] [--allow-http]
//!
//! The public key comes from `plugins.updater.pubkey` in `tauri.conf.json` (override with
//! `--conf <path>`). Used by `release.yml` so a bad artifact fails the release instead of the users.

use anyhow::{bail, ensure, Context, Result};
use std::path::PathBuf;
use vbot_desktop::web_update::{self, WebJson, SHELL_FINGERPRINT};

fn main() -> Result<()> {
    let mut positional = Vec::new();
    let mut expect_version = None;
    let mut allow_http = false;
    let mut conf = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/tauri.conf.json"));
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--expect-version" => expect_version = Some(args.next().context("--expect-version needs a value")?),
            "--allow-http" => allow_http = true,
            "--conf" => conf = PathBuf::from(args.next().context("--conf needs a value")?),
            other if other.starts_with("--") => bail!("unknown option {other}"),
            _ => positional.push(arg),
        }
    }
    let [web_json, zip] = positional.as_slice() else {
        bail!("usage: verify_web_bundle <web.json> <web-X.Y.Z.zip> [--expect-version X.Y.Z] [--conf tauri.conf.json]");
    };

    let web: WebJson = serde_json::from_slice(&std::fs::read(web_json).with_context(|| format!("reading {web_json}"))?)
        .context("web.json is not valid")?;
    let zip_bytes = std::fs::read(zip).with_context(|| format!("reading {zip}"))?;
    let conf: serde_json::Value = serde_json::from_slice(&std::fs::read(&conf).with_context(|| format!("reading {}", conf.display()))?)?;
    let pubkey = conf["plugins"]["updater"]["pubkey"].as_str().context("plugins.updater.pubkey is not set")?;

    if let Some(expected) = &expect_version {
        ensure!(&web.version == expected, "web.json version {} is not the expected {expected}", web.version);
    }
    ensure!(allow_http || web.url.starts_with("https://"), "web.json url must be https: {}", web.url);
    ensure!(
        web.url.ends_with(&format!("/web-{}.zip", web.version)),
        "web.json url {} does not point at web-{}.zip",
        web.url,
        web.version
    );
    ensure!(
        web.shell_fingerprint == SHELL_FINGERPRINT,
        "bundle was built for shell API {} but this checkout is {SHELL_FINGERPRINT}",
        web.shell_fingerprint
    );

    // Same code path the client runs after downloading: signature, unpack, manifest, hashes.
    let root = tempfile::tempdir()?;
    web_update::stage_bundle(root.path(), &web, &zip_bytes, pubkey, "0.0.0", SHELL_FINGERPRINT)?;
    let manifest = web_update::verify_dir(&root.path().join(&web.version))?;
    ensure!(
        manifest.shell_fingerprint == web.shell_fingerprint,
        "manifest shellFingerprint {} differs from web.json {}",
        manifest.shell_fingerprint,
        web.shell_fingerprint
    );

    println!("OK web {} (shell {}, {} files, {} bytes)", web.version, web.shell_fingerprint, manifest.files.len(), zip_bytes.len());
    Ok(())
}
