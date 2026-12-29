import type { AppConnectionItem, BotGrantViewItem, BotSummary, RemoteMcpToolItem } from '../botClient.ts';

export type ToolMode = 'allow' | 'ask' | 'deny';

// Tool permissions can carry a wildcard "*" and the value "default" (= selected, follow the
// normal rule: read-only tools run, write tools ask). Tools marked always_confirm always ask.
export function effectiveToolMode(tool: RemoteMcpToolItem, grant?: BotGrantViewItem): ToolMode {
  if (tool.always_confirm) return 'ask';
  const raw = grant?.tool_perms?.[tool.name] ?? grant?.tool_perms?.['*'];
  const mode = (raw === 'default' ? undefined : raw) ?? tool.effective_mode;
  return mode === 'allow' || mode === 'deny' ? mode : 'ask';
}

// The server preserves denials when an entry is omitted. Switching to "ask"
// must explicitly replace it, even when the default is also "ask".
export function withToolMode(grant: BotGrantViewItem, tool: string, mode: ToolMode) {
  return { ...grant.tool_perms, [tool]: mode };
}

export function connectionIssue(connection: AppConnectionItem, zh: boolean): string {
  if (connection.status === 'ok') return '';
  if (connection.status === 'expired') {
    return zh ? '凭据已失效，请重新连接。更换凭据后需要重新授权同事。'
      : 'Credentials expired. Reconnect and grant teammates access again after changing credentials.';
  }
  if (connection.kind === 'mcp_http' && connection.status === 'error') {
    return zh ? '工具服务暂不可用，可刷新工具权限重试。' : 'Tool service unavailable. Refresh the tool permissions to retry.';
  }
  return zh ? '连接状态待核对。' : 'Check connection status.';
}

// A bot_id on apps.catalog.connect silently grants that teammate access.
export function connectionPayload(slug: string, endpoint: string, token: string) {
  return { slug, endpoint_url: endpoint.trim(), token: token.trim() };
}

/** 组装授权请求体（SaveBotGrantInput）；员工 id 走路径参数，由调用方传给 saveBotGrant。 */
export function grantPayload(grant: BotGrantViewItem, enabled: boolean, permissions = grant.tool_perms) {
  return { connection_id: grant.connection.connection_id, enabled, tool_perms: permissions ?? {} };
}

export type GrantsByBot = Record<string, BotGrantViewItem[] | null>;

export function connectionAccess(connectionId: string, bots: BotSummary[], grants: GrantsByBot) {
  const granted: BotSummary[] = [];
  const unknown: BotSummary[] = [];
  const members = bots.map((bot) => {
    const grant = grants[bot.bot_id]?.find((g) => g.connection?.connection_id === connectionId && typeof g.enabled === 'boolean');
    if (!grant) unknown.push(bot);
    else if (grant.enabled) granted.push(bot);
    return { bot, grant };
  });
  return { granted, unknown, members };
}

export function grantConfirmation(bot: BotSummary, grant: BotGrantViewItem, zh: boolean) {
  const app = grant.connection.name;
  if (grant.enabled) {
    return {
      title: zh ? '撤销同事授权？' : 'Revoke teammate access?',
      description: zh ? `撤销后，${bot.name} 将无法使用「${app}」。账号连接和其他同事的权限不变。`
        : `${bot.name} will lose access to ${app}. The account and other teammates are unaffected.`,
      confirmLabel: zh ? '撤销授权' : 'Revoke access',
      destructive: true,
    };
  }
  const allowed = Object.entries(grant.tool_perms ?? {}).filter(([, mode]) => mode === 'allow').map(([name]) => name);
  return {
    title: zh ? '确认授权对象' : 'Confirm teammate access',
    description: [
      zh ? `允许 ${bot.name} 使用「${app}」。现有岗位和工具权限仍然生效。`
        : `Allow ${bot.name} to use ${app}. Existing role and tool permissions apply.`,
      allowed.length ? (zh ? '已设为免审的工具　' : 'Tools allowed without approval · ') + allowed.join(zh ? '、' : ', ') : '',
    ].filter(Boolean).join('\n'),
    confirmLabel: zh ? '确认授权' : 'Grant access',
    destructive: false,
  };
}
