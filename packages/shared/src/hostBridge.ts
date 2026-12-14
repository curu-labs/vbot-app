/**
 * HostBridgeApi — the contract between the shared UI (`@vbot/ui`) and any host environment.
 *
 * Host implementations (`RustDesktopHostController` for native Tauri desktop,
 * `CloudBotBridgeController` for pure browser/cloud mode) register their bridge
 * via `registerHostBridge(api)` at startup.
 */
/**
 * Capabilities that a host environment may provide.
 * The Webview queries these at startup to conditionally enable UI features
 * that depend on host-specific functionality.
 */
export interface HostCapabilities {
  /** Host can insert text into the active editor at cursor position */
  insertText?: boolean;
  /** Host can open a file in the editor/viewer */
  openFile?: boolean;
  /** Host can show a native diff view */
  nativeDiff?: boolean;
  /** Host can export audit logs to a file */
  auditExport?: boolean;
}

export interface HostBridgeApi {
  /**
   * Send a message to the host.
   */
  postMessage(message: import('./webviewMessages').WebviewToHostWireMessage): void;

  /**
   * Retrieve previously persisted UI state.
   */
  getState(): unknown;

  /**
   * Persist UI state across reloads.
   */
  setState(state: unknown): void;

  /**
   * Query which capabilities the host environment supports.
   * Optional — if not implemented, the UI assumes no extended capabilities.
   */
  getCapabilities?(): HostCapabilities;
}

const HOST_BRIDGE_KEY = Symbol.for('vbot.hostBridge');

type GlobalWithHostBridge = typeof globalThis & {
  [HOST_BRIDGE_KEY]?: HostBridgeApi;
};

/**
 * Registers the active host bridge (`RustDesktopHostController` or `CloudBotBridgeController`)
 * for `@vbot/ui/bridge`.
 */
export function registerHostBridge(api: HostBridgeApi): void {
  (globalThis as GlobalWithHostBridge)[HOST_BRIDGE_KEY] = api;
}

/**
 * Returns the registered host bridge, if any.
 */
export function getRegisteredHostBridge(): HostBridgeApi | undefined {
  return (globalThis as GlobalWithHostBridge)[HOST_BRIDGE_KEY];
}
