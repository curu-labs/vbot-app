# Security Policy

Please do **NOT** report security vulnerabilities through public GitHub issues.

Instead, report suspected vulnerabilities privately via **[GitHub Private Vulnerability Reporting](https://github.com/curu-labs/vbot-app/security/advisories/new)**.

## Client Security Boundaries

- **Local Credential Protection**: Desktop control-plane session tokens are persisted locally with strict `0600` permissions and Loopback SSO replay protection.
- **Zero-Secret Runner Execution**: Embedded `vcoder-runner` scrubs sensitive shell environment secrets and enforces canonicalized workspace path confinement (`WorkspaceGuard`).
- **Secret Paste Guard**: Composer intercepts accidental `sk-`, `ghp_`, and JWT pastes before transmission into chat logs, guiding users to store credentials in the encrypted `vbot-controld` Vault.
