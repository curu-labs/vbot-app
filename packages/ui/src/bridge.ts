/**
 * Host Bridge
 *
 * Abstracts communication between `@vbot/ui` and the active host environment
 * (`RustDesktopHostController` or `CloudBotBridgeController`).
 * Hosts register themselves via `registerHostBridge(api)` from `@vbot/shared`.
 */
import {
    BRIDGE_PROTOCOL_VERSION,
    getRegisteredHostBridge,
    registerHostBridge,
    type HostBridgeApi,
    type HostCapabilities,
    type KnownWebviewMessage,
} from '@vbot/shared';
import { createRpcClient, type RpcClient } from '@vbot/shared/rpc';
import { subscribeHostMessages, type HostMessageListener } from './hostMessageBus';

const NOOP_BRIDGE: HostBridgeApi = {
    postMessage: () => {},
    getState: () => undefined,
    setState: () => {},
};

let warnedMissingBridge = false;

function getHostBridge(): HostBridgeApi {
    const api = getRegisteredHostBridge();
    if (api) return api;
    if (!warnedMissingBridge) {
        warnedMissingBridge = true;
        console.warn('[VBot UI][bridge] Host bridge not registered. postMessage is a no-op.');
    }
    return NOOP_BRIDGE;
}

export function postMessage(message: KnownWebviewMessage): void {
    // Envelope 版本戳：宿主在桥边界比对 BRIDGE_PROTOCOL_VERSION，
    // 双端发版错位时给出告警（消息本身始终放行，向后兼容）。
    getHostBridge().postMessage({ ...message, _protocol: BRIDGE_PROTOCOL_VERSION });
}

/**
 * 类型化请求/响应（见 packages/shared/src/rpc）。回包可能被宿主批量合并，
 * 经 normalizeHostMessages 展开后再交给客户端按 id 匹配。
 */
let rpcClientInstance: RpcClient | undefined;

function getOrCreateRpcClient(): RpcClient {
    if (!rpcClientInstance) {
        rpcClientInstance = createRpcClient({
            post: (envelope) => getHostBridge().postMessage({ ...envelope, _protocol: BRIDGE_PROTOCOL_VERSION }),
            subscribe: (listener) => subscribeHostMessages((message) => listener(message)),
        });
    }
    return rpcClientInstance;
}

export const rpc: RpcClient = {
    request(method, params, options) {
        return getOrCreateRpcClient().request(method, params, options);
    },
    dispose() {
        rpcClientInstance?.dispose();
        rpcClientInstance = undefined;
    },
};

export { registerHostBridge, subscribeHostMessages, type HostMessageListener };

export function getState<T>(): T | undefined {
    return getHostBridge().getState() as T | undefined;
}

export function setState<T>(state: T): void {
    getHostBridge().setState(state);
}

export function getCapabilities(): HostCapabilities {
    const bridge = getHostBridge();
    return bridge.getCapabilities ? bridge.getCapabilities() : {};
}
