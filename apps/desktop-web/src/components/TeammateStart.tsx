import { useEffect, useState } from 'react';
import { ArrowUpLeft, ShieldCheck } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { useStore } from '@vbot/ui/store/useStore';
import type { BotGrantViewItem, BotSummary } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { teammatePrompts } from './teammatePrompts.ts';

export function TeammateStart({ bot, controller, appsRev, onGrants }: {
  bot: BotSummary;
  controller: CloudBotBridgeController;
  appsRev: number;
  onGrants?: () => void;
}) {
  const zh = useI18n().language.startsWith('zh');
  const [count, setCount] = useState<number>();
  const examples = teammatePrompts(bot.role, bot.is_primary, zh);
  useEffect(() => {
    let current = true;
    setCount(undefined);
    controller.callCloudRpc<{ grants: BotGrantViewItem[] }>('bot.grants.list', { bot_id: bot.bot_id })
      .then(({ grants }) => { if (current && Array.isArray(grants)) setCount(grants.filter(g => g.enabled).length); })
      .catch(() => { /* Keep the manual permissions entry available. */ });
    return () => { current = false; };
  }, [controller, bot.bot_id, appsRev]);
  const insert = (text: string) => {
    const state = useStore.getState();
    const session = bot.session_id;
    if (state.currentSessionId !== session) return;
    const draft = state.sessionStates.get(session)?.composerDraft?.text;
    state.updateComposerDraft(session, { text: draft ? draft + '\n' + text : text });
    requestAnimationFrame(() => document.getElementById('input')?.focus());
  };
  return (
    <div data-slot="teammate-start" className="w-full max-w-[398px] text-left text-[length:calc(13px*var(--vc-font-scale,1))]">
      <p className="mb-1 px-2 text-xs text-muted-foreground">{zh ? '选一句，补充材料后发送' : 'Pick a prompt and add your material'}</p>
      {examples.map(text => (
        <button key={text} type="button" onClick={() => insert(text)}
          className="flex w-full items-center justify-between gap-2 rounded-md border-b border-border px-2 py-3 text-left hover:bg-muted hover:text-link">
          {text}<ArrowUpLeft className="shrink-0 text-muted-foreground" size={15}/>
        </button>
      ))}
      {onGrants && (
        <button type="button" onClick={onGrants} className="mt-3 flex items-center gap-1.5 rounded-md px-2 py-2 text-xs text-link hover:bg-muted">
          <ShieldCheck size={14}/>
          {count == null ? (zh ? '查看同事授权' : 'Review permissions') : count === 0
            ? (zh ? '以上示例无需连接应用 · 管理应用' : 'No app access needed here · Manage apps')
            : (zh ? '已授权 ' + count + ' 个应用 · 管理' : 'Enabled apps · ' + count + ' · Manage')}
        </button>
      )}
    </div>
  );
}
