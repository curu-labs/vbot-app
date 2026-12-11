import type { PendingApproval } from '../types';

// 用户自己电脑上的编辑审批原因（agent-core policy/gate.go DeviceGate）；只有这条路径带规则键、能被记住。
// 沙箱电脑与硬拦截（“always requires confirmation”）没有规则键，点“始终允许”等于仅一次，所以不显示按钮。
// shortcut: 靠服务端英文原因判断，原因改文案会让按钮消失（只会隐藏，不会误导）；服务端下发 always_allow 字段后改读字段。
const DEVICE_EDIT_REASON_RE = /^file modification on the user's computer requires confirmation/;

/** 用户电脑上的各类确认原因：卡内已有标题、路径、命令，英文原因只会造成中英混排。 */
export const DEVICE_REASON_RE = /\bon the user's computer\b.*\brequires confirmation\b/;

/**
 * 是否提供“始终允许”：服务端会在审批通过时记住规则的才给。
 * bash 不给：服务端命令族只取首词、不识别 sh/sudo 与复合命令，记下来范围不可控。
 */
export function canRemember(a: PendingApproval): boolean {
  if (a.appConnect || a.toolName === 'app_grant') return false;
  // MCP 调用本身会让回合进入污染态，所以污染时也给按钮，风险由警告条提示；
  // 落库位置由宿主按 mcpCall 决定，只对当前同事生效。
  if (a.type === 'mcp') return !!a.mcpCall;
  if (a.type === 'file_write') return !a.tainted && DEVICE_EDIT_REASON_RE.test(a.summary ?? '');
  return false;
}
