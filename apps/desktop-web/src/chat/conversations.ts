import type { BotSummary } from '../botClient.ts';
import type { SessionView } from '../transport/c2.ts';

// Every teammate has one resident session, even before its first message.
// bot.list is refreshed on completion, while session.list may lag behind it.
export function conversations(bots: BotSummary[], sessions: SessionView[]) {
  const times = new Map(sessions.map((s) => [s.session_id, s.updated_at_ms]));
  return bots
    .filter((bot) => bot.session_id && (bot.preview?.trim() || bot.last_finished_seq > 0 ||
      bot.has_pending || bot.turn_status === 'running'))
    .map((bot) => {
      const title = bot.preview?.trim() || bot.name;
      const time = Math.max(times.get(bot.session_id) || 0, bot.updated_at_ms || bot.created_at_ms || 0);
      return {
        bot,
        id: bot.bot_id,
        title,
        updatedAt: new Date(time).toISOString(),
        tooltip: title === bot.name ? title : `${bot.name} · ${title}`,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// An open session (including a reconnect) takes precedence over the last
// employee viewed on this device. Never open an id outside this account's roster.
export function resumeTeammate(bots: BotSummary[], sessionId: string | null, savedBotId: string | null) {
  return bots.find((bot) => bot.session_id === sessionId)
    ?? bots.find((bot) => bot.bot_id === savedBotId)
    ?? bots.find((bot) => bot.is_primary)
    ?? bots[0];
}
