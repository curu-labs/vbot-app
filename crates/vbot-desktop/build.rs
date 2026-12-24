use std::{
    env, fs,
    path::{Path, PathBuf},
};

/// Fingerprint of everything that is compiled into the shell. A web bundle is only installed by a shell
/// whose fingerprint equals the one the bundle was built with (see `web_update.rs`), which makes the
/// bundle exactly equivalent to a full installer update: if any Rust code, dependency, Tauri config or
/// capability changed, the fingerprint changes and that release is delivered as a full installer.
///
/// Inputs (all platform independent: line endings are normalized, versions are excluded so a plain
/// version bump does not change it):
///   * every `src/**/*.rs` except test files, minus the trailing `#[cfg(test)]` section
///   * `Cargo.toml` of this crate and of the workspace, and `Cargo.lock` (version of this crate excluded)
///   * `tauri.conf.json` without its top-level `version`, and `capabilities/*.json`
///   * the `@tauri-apps/*` lines of `pnpm-lock.yaml` (the front-end's Tauri JS API must match the shell)
fn generate_shell_fingerprint() {
    use sha2::{Digest, Sha256};

    for path in ["src", "capabilities", "Cargo.toml", "tauri.conf.json", "../Cargo.toml", "../Cargo.lock", "../../pnpm-lock.yaml"] {
        println!("cargo:rerun-if-changed={path}");
    }

    let mut hasher = Sha256::new();
    let mut feed = |label: &str, text: &str| {
        hasher.update(format!("{label}\n{}\n", text.replace("\r\n", "\n")));
    };

    // Rust sources
    let mut sources = Vec::new();
    collect_rs(Path::new("src"), &mut sources);
    sources.sort();
    assert!(!sources.is_empty(), "found no Rust sources under src/; the fingerprint scan is stale");
    for path in &sources {
        let text = fs::read_to_string(path).expect("read source").replace("\r\n", "\n");
        let production = text.split("#[cfg(test)]").next().unwrap_or(&text);
        feed(&format!("src:{}", slash(path)), production);
    }

    // Cargo manifests and lock file, without the package version
    feed("Cargo.toml", &strip_version_lines(&fs::read_to_string("Cargo.toml").expect("read Cargo.toml")));
    feed("../Cargo.toml", &strip_version_lines(&fs::read_to_string("../Cargo.toml").expect("read workspace Cargo.toml")));
    let lock = fs::read_to_string("../Cargo.lock").expect("read Cargo.lock").replace("\r\n", "\n");
    let mut kept = Vec::new();
    let mut previous = "";
    for line in lock.lines() {
        if !(previous == "name = \"vbot-desktop\"" && line.starts_with("version = ")) {
            kept.push(line);
        }
        previous = line;
    }
    feed("../Cargo.lock", &kept.join("\n"));

    // Tauri config (without version) and capabilities
    let mut conf: serde_json::Value = serde_json::from_str(&fs::read_to_string("tauri.conf.json").expect("read tauri.conf.json")).expect("tauri.conf.json");
    if let Some(object) = conf.as_object_mut() {
        object.remove("version");
    }
    feed("tauri.conf.json", &conf.to_string());
    let mut caps: Vec<PathBuf> = fs::read_dir("capabilities")
        .map(|d| d.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect())
        .unwrap_or_default();
    caps.sort();
    for path in &caps {
        let value: serde_json::Value = serde_json::from_str(&fs::read_to_string(path).expect("read capability")).expect("capability json");
        feed(&format!("capability:{}", slash(path)), &value.to_string());
    }

    // The front-end's Tauri JS packages must match the plugins compiled into the shell.
    if let Ok(pnpm) = fs::read_to_string("../../pnpm-lock.yaml") {
        let mut lines: Vec<&str> = pnpm.lines().map(str::trim).filter(|l| l.contains("@tauri-apps/")).collect();
        lines.sort();
        feed("pnpm-lock:@tauri-apps", &lines.join("\n"));
    }

    let digest: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    let out = Path::new(&env::var("OUT_DIR").expect("OUT_DIR")).join("shell_fingerprint.rs");
    fs::write(out, format!("pub const SHELL_FINGERPRINT: &str = \"{}\";\n", &digest[..16])).expect("write shell_fingerprint.rs");
}

fn collect_rs(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_rs(&path, out);
        } else if path.extension().is_some_and(|x| x == "rs") && !path.file_stem().is_some_and(|s| s.to_string_lossy().ends_with("_tests")) {
            out.push(path);
        }
    }
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// Drops top-level `version = "..."` lines (the crate/workspace version changes with every release).
fn strip_version_lines(text: &str) -> String {
    text.replace("\r\n", "\n").lines().filter(|l| !l.starts_with("version = ")).collect::<Vec<_>>().join("\n")
}

fn main() {
    generate_shell_fingerprint();
    #[cfg(feature = "tauri-shell")]
    tauri_build::build();
}
