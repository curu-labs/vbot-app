import {
    BRIDGE_PROTOCOL_VERSION,
    type HostBridgeApi,
    type HostCapabilities,
    type KnownWebviewMessage,
} from '@vbot/shared';
import { createRpcClient, type RpcClient } from '@vbot/shared/rpc';
import { subscribeHostMessages, type HostMessageListener } from './hostMessageBus';

// The app installs its transport before the UI store is mounted. Shared
// components can still render in isolation without a browser global.
let host: HostBridgeApi = {
    postMessage: () => {},
    getState: () => undefined,
    setState: () => {},
};

export function installUIHost(transport: HostBridgeApi): void {
    host = transport;
}

export function postMessage(message: KnownWebviewMessage): void {
    // Envelope 版本戳：宿主在桥边界比对 BRIDGE_PROTOCOL_VERSION，
    // 双端发版错位时给出告警（消息本身始终放行，向后兼容）。
    host.postMessage({ ...message, _protocol: BRIDGE_PROTOCOL_VERSION });
}

/**
 * 类型化请求/响应（见 packages/shared/src/rpc）。回包可能被宿主批量合并，
 * 经 normalizeHostMessages 展开后再交给客户端按 id 匹配。
 */
let rpcClientInstance: RpcClient | undefined;

function getOrCreateRpcClient(): RpcClient {
    if (!rpcClientInstance) {
        rpcClientInstance = createRpcClient({
            post: (envelope) => host.postMessage({ ...envelope, _protocol: BRIDGE_PROTOCOL_VERSION }),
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

export { subscribeHostMessages, type HostMessageListener };

export function getState<T>(): T | undefined {
    return host.getState() as T | undefined;
}

export function setState<T>(state: T): void {
    host.setState(state);
}

export function getCapabilities(): HostCapabilities {
    return host.getCapabilities ? host.getCapabilities() : {};
}

export { host as vscode };
