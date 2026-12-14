import { useEffect, useState } from 'react';
import { ArrowUpLeft, ShieldCheck } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { useStore } from '@vbot/ui/store/useStore';
import type { BotGrantViewItem, BotSummary } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';

const starters: Record<string, [string, string][]> = {
  chief: [
    ['帮我梳理今天要做的事，按优先级排序。', 'Prioritize my tasks for today.'],
    ['整理上周的项目进展，先给我一份周报草稿。', 'Draft a report on last week’s project progress.'],
  ],
  swe: [
    ['梳理这个项目的目录，标出主要入口。', 'Map the project and its main entry points.'],
    ['分析最近一次构建失败的原因，给出修复建议。', 'Investigate the last failed build and suggest a fix.'],
  ],
  plane: [
    ['列出本周到期的任务，标出可能延期的项。', 'List tasks due this week and flag any at risk.'],
    ['根据最近的项目动态，拟一份周会议程。', 'Draft an agenda from recent project updates.'],
  ],
  feishu: [
    ['整理今天的会议安排和需要准备的材料。', 'List today’s meetings and what I need to prepare.'],
    ['汇总今天群里提到我的消息，列出待回复项。', 'Summarize today’s mentions and flag open questions.'],
  ],
  pr_review: [
    ['检查这次改动对现有用户的影响。', 'Check how this change affects existing users.'],
    ['整理这次提交还需要补充的测试用例。', 'List the missing tests for this change.'],
  ],
  oncall: [
    ['汇总昨晚的告警，按影响范围排序。', 'Rank last night’s alerts by impact.'],
    ['检查最近的部署记录，列出异常。', 'Review recent deployments for anomalies.'],
  ],
  playtest: [
    ['为新用户首次体验设计一组测试用例。', 'Plan test cases for first-time users.'],
    ['列出本次更新需要回归的关键流程。', 'List key flows to retest after this update.'],
  ],
  committer: [
    ['检查提交前还有哪些遗漏。', 'Check if anything is missing before I commit.'],
    ['根据当前改动拟一份提交说明。', 'Draft a commit message for my changes.'],
  ],
  '内容运营': [
    ['根据这次更新写一份产品发布说明。', 'Draft release notes for this update.'],
    ['帮我拟三个适合新用户的选题。', 'Suggest three topics for new users.'],
  ],
  '知识管理员': [
    ['把这份会议记录整理成决议和待办。', 'Turn these meeting notes into decisions and tasks.'],
    ['根据已有资料，整理一份新成员入门指南。', 'Draft a starter guide from existing materials.'],
  ],
  general: [
    ['介绍一下你能帮我做哪些事。', 'What can you help me with?'],
    ['帮我把接下来的工作拆成具体步骤。', 'Break my next task down into actionable steps.'],
  ],
};

export function TeammateStart({ bot, controller, appsRev, onGrants }: {
  bot: BotSummary;
  controller: CloudBotBridgeController;
  appsRev: number;
  onGrants?: () => void;
}) {
  const zh = useI18n().language.startsWith('zh');
  const [count, setCount] = useState<number>();
  const examples = starters[bot.role || ''] ?? starters[bot.is_primary ? 'chief' : 'general'];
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
    <div data-slot="teammate-start" className="w-full max-w-[398px] text-left text-[13px]">
      <p className="mb-1 px-2 text-xs text-muted-foreground">{zh ? '选一句，编辑后发送' : 'Choose a prompt to edit'}</p>
      {examples.map(pair => (
        <button key={pair[0]} type="button" onClick={() => insert(pair[zh ? 0 : 1])}
          className="flex w-full items-center justify-between gap-2 rounded-md border-b border-border px-2 py-3 text-left hover:bg-muted hover:text-link">
          {pair[zh ? 0 : 1]}<ArrowUpLeft className="shrink-0 text-muted-foreground" size={15}/>
        </button>
      ))}
      {onGrants && (
        <button type="button" onClick={onGrants} className="mt-3 flex items-center gap-1.5 rounded-md px-2 py-2 text-xs text-link hover:bg-muted">
          <ShieldCheck size={14}/>
          {count == null ? (zh ? '查看同事授权' : 'Review permissions') : count === 0
            ? (zh ? '尚未授权应用 · 去授权' : 'No apps enabled · Grant access')
            : (zh ? '已授权 ' + count + ' 个应用 · 管理' : 'Enabled apps · ' + count + ' · Manage')}
        </button>
      )}
    </div>
  );
}
