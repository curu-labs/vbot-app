import { useEffect, useState } from 'react';
import { botsApi } from '../api/domains/index.ts';
import type { components } from '../api/types.ts';
import type { BotSummary } from '../botClient.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';

type BotDeliverable = components['schemas']['Deliverable'];
type Results = Map<string, BotDeliverable[] | null>;

/** Polling replaces the array of bots every 5s. Fetch once per membership change,
 * and refresh just the affected session upon a new delivery. */
export function useDeliverables(controller: CloudBotBridgeController, bots: BotSummary[], open: boolean) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ roster: string; results: Results }>();
  const roster = open ? JSON.stringify(bots.map(b => [b.bot_id, b.session_id]).sort()) : '';
  useEffect(() => {
    if (!roster) {
      setSnapshot(undefined);
      return;
    }
    const members: [string, string][] = JSON.parse(roster);
    const tickets = new Map<string, symbol>();
    let alive = true;
    setSnapshot({ roster, results: new Map() });
    const load = async (botId: string) => {
      const ticket = Symbol();
      tickets.set(botId, ticket);
      let rows: BotDeliverable[] | null = null;
      try {
        const result = await botsApi.listBotDeliverables(controller.api, botId);
        rows = result.deliverables ?? [];
      } catch { /* A partial list is useful. Expose a retry for missing results. */ }
      if (alive && tickets.get(botId) === ticket) {
        setSnapshot(previous => previous?.roster === roster
          ? { roster, results: new Map(previous.results).set(botId, rows) } : previous);
      }
    };
    const queue = [...members];
    const worker = async () => {
      while (alive && queue.length) {
        const [id] = queue.shift()!;
        await load(id);
      }
    };
    for (let i = 0; i < Math.min(4, members.length); i++) void worker();
    const off = controller.onSessionEvent(event => {
      if (event.kind !== 'deliverable_added') return;
      const member = members.find(([, session]) => session === event.session_id);
      if (member) void load(member[0]);
    });
    return () => { alive = false; off(); };
  }, [controller, revision, roster]);
  const results = snapshot?.roster === roster ? snapshot.results : undefined;
  const rows = bots.flatMap(bot => (results?.get(bot.bot_id) ?? []).map(item => ({ bot, item })))
    .sort((a, b) => b.item.updated_at_ms - a.item.updated_at_ms);
  return {
    rows,
    pending: open && bots.some(bot => !results?.has(bot.bot_id)),
    failed: bots.filter(bot => results?.get(bot.bot_id) === null),
    retry: () => setRevision(value => value + 1),
  };
}
