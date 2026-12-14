import type { BotGrantViewItem, BotSummary } from '../botClient.ts';

// A bot_id on apps.catalog.connect silently grants that teammate access.
export function connectionPayload(slug: string, endpoint: string, token: string) {
  return { slug, endpoint_url: endpoint.trim(), token: token.trim() };
}

export function grantPayload(botId: string, grant: BotGrantViewItem, enabled: boolean, permissions = grant.tool_perms) {
  return {
    bot_id: botId, connection_id: grant.connection.connection_id,
    enabled, tool_perms: permissions ?? {},
  };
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
