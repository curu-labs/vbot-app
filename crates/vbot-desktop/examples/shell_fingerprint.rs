//! Prints the fingerprint of this checkout's shell API surface (what `pack-web.mjs --shell-fingerprint` needs).
//!
//! cargo run --locked -q -p vbot-desktop --example shell_fingerprint

fn main() {
    println!("{}", vbot_desktop::web_update::SHELL_FINGERPRINT);
}
