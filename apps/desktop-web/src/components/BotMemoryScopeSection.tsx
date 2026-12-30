import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Brain, ChevronDown, ChevronRight, History, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';
import { memoryApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { BotMemory, components } from '../api/types.ts';
import { ago } from './relativeTime.ts';

interface BotMemoryScopeSectionProps {
  /** 个人记忆需要 bot；团队记忆只按账号区分，可不传。 */
  bot?: BotSummary;
  /** 'bot' = 该同事的个人记忆（同事详情），'team' = 全员共享记忆（团队弹窗）。 */
  scope: 'bot' | 'team';
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (err: string | null) => void;
}

type MemoryJournalEntry = components['schemas']['MemoryJournal'];

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

/** 'user' → 你；'bot:小白' → 小白；其他原样显示。 */
function who(actor: string | undefined, zh: boolean): string {
  if (!actor || actor === 'user') return zh ? '你' : 'You';
  return actor.startsWith('bot:') ? actor.slice(4) : actor;
}

const OP_STYLE: Record<string, string> = {
  add: 'bg-success/10 text-success',
  replace: 'bg-primary/10 text-link',
  remove: 'bg-destructive/10 text-destructive',
  undo: 'bg-warning/10 text-warning',
};

const rowAction = 'inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&>svg]:size-3.5';
// 操作按钮平时淡出，悬停或键盘聚焦时出现；触屏设备常显
const rowActions = 'flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100';

export function BotMemoryScopeSection({
  bot,
  scope,
  controller,
  onStatus,
  onError,
}: BotMemoryScopeSectionProps) {
  const zh = useI18n().language.startsWith('zh');
  const [memories, setMemories] = useState<BotMemory[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [archivedItems, setArchivedItems] = useState<BotMemory[]>([]);
  const [quota, setQuota] = useState<{ max_items: number; max_bytes: number }>({
    max_items: 50,
    max_bytes: 4000,
  });

  const [newContent, setNewContent] = useState('');
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [journalOpen, setJournalOpen] = useState(false);
  const [journal, setJournal] = useState<MemoryJournalEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [tidyBusy, setTidyBusy] = useState(false);

  const botId = bot?.bot_id;
  // 个人记忆和团队记忆是两套接口：按 scope 选择对应端点；个人记忆缺少 bot 时不发请求。
  const memoryOps = useMemo(() => {
    const api = controller.api;
    if (scope === 'team') {
      return {
        list: (includeArchived: boolean) => memoryApi.listTeamMemories(api, { include_archived: includeArchived }),
        journal: () => memoryApi.listTeamMemoryJournal(api),
        create: (content: string) => memoryApi.createTeamMemory(api, content),
        replace: (memoryId: string, content: string) => memoryApi.replaceTeamMemory(api, memoryId, content),
        remove: (memoryId: string) => memoryApi.deleteTeamMemory(api, memoryId),
      };
    }
    if (!botId) return null;
    return {
      list: (includeArchived: boolean) => memoryApi.listBotMemories(api, botId, { include_archived: includeArchived }),
      journal: () => memoryApi.listBotMemoryJournal(api, botId),
      create: (content: string) => memoryApi.createBotMemory(api, botId, content),
      replace: (memoryId: string, content: string) => memoryApi.replaceBotMemory(api, botId, memoryId, content),
      remove: (memoryId: string) => memoryApi.deleteBotMemory(api, botId, memoryId),
    };
  }, [botId, controller, scope]);

  const loadScopeData = useCallback(async () => {
    if (!memoryOps) return;
    try {
      const res = await memoryOps.list(archivedOpen);
      setMemories(Array.isArray(res?.memories) ? res.memories : []);
      setArchivedCount(res?.archived_count ?? 0);
      if (archivedOpen) {
        setArchivedItems(Array.isArray(res?.archived) ? res.archived : []);
      }
      if (res?.quota) {
        setQuota(res.quota);
      }
      if (journalOpen) {
        const jRes = await memoryOps.journal();
        setJournal(jRes.journal ?? []);
      }
    } catch (e) {
      onError(errorMessageForUi(e));
    }
  }, [archivedOpen, journalOpen, memoryOps, onError]);

  useEffect(() => {
    void loadScopeData();
  }, [loadScopeData]);

  useEffect(() => {
    const onMemChanged = () => {
      void loadScopeData();
    };
    window.addEventListener('vbot:memory-changed', onMemChanged);
    return () => window.removeEventListener('vbot:memory-changed', onMemChanged);
  }, [loadScopeData]);

  const newBytes = utf8Bytes(newContent);

  const closeWrite = () => {
    setWriting(false);
    setNewContent('');
    setWriteError(null);
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim() || !memoryOps) return;
    setBusy(true);
    setWriteError(null);
    onError(null);
    onStatus(null);
    try {
      const res = await memoryOps.create(newContent.trim());
      closeWrite();
      if (res?.duplicate) {
        onStatus(zh ? '已有相同内容，未重复记录' : 'Identical memory already exists; not saved again');
      } else if ((res?.demoted ?? 0) > 0) {
        onStatus(
          zh
            ? `已保存；常驻区已满，较早的 ${res.demoted} 条旧记忆已自动移入归档（可在下方展开查看或由 Bot 用 memory_recall 检索）`
            : `Saved. The active area is full, so ${res.demoted} older ${res.demoted === 1 ? 'memory was' : 'memories were'} moved to the archive automatically (expand below to view, or the bot can find them with memory_recall)`,
        );
      } else {
        onStatus(scope === 'team'
          ? (zh ? '已写入团队共享记忆' : 'Saved to team shared memory')
          : (zh ? '已写入个人长期记忆' : 'Saved to personal long-term memory'));
      }
      await loadScopeData();
    } catch (err) {
      setWriteError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (memoryId: string) => {
    if (!editingText.trim() || !memoryOps) return;
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await memoryOps.replace(memoryId, editingText.trim());
      setEditingId(null);
      setEditingText('');
      if ((res?.demoted ?? 0) > 0) {
        onStatus(zh
          ? `已更新记忆；较早的 ${res.demoted} 条记忆已移入归档`
          : `Memory updated; ${res.demoted} older ${res.demoted === 1 ? 'memory was' : 'memories were'} moved to the archive`);
      } else {
        onStatus(zh ? '已更新记忆（可在变更流水中一键撤销）' : 'Memory updated (you can undo it from the change log)');
      }
      await loadScopeData();
    } catch (err) {
      onError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (memoryId: string) => {
    if (!memoryOps) return;
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      await memoryOps.remove(memoryId);
      onStatus(zh ? '已删除记忆（可在变更流水中一键撤销）' : 'Memory deleted (you can undo it from the change log)');
      await loadScopeData();
    } catch (err) {
      onError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async (journalId: string) => {
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      await memoryApi.undoMemoryJournal(controller.api, journalId);
      onStatus(zh ? '已撤销该次记忆变更，恢复原有内容' : 'Memory change undone; original content restored');
      await loadScopeData();
    } catch (err) {
      onError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const handleManualTidy = async () => {
    // 整理只支持个人记忆，团队记忆下按钮不渲染
    if (!botId) return;
    setTidyBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await memoryApi.tidyBotMemories(controller.api, botId);
      const n = res?.applied ?? 0;
      onStatus(
        n > 0
          ? (zh
            ? `已从最新对话整理更新 ${n} 条长期记忆（可在变更流水查看并撤销）`
            : `Updated ${n} long-term ${n === 1 ? 'memory' : 'memories'} from recent conversations (view or undo in the change log)`)
          : (zh ? '已扫描最新对话，暂无需要新增或合并的长期记忆' : 'Scanned recent conversations; no long-term memories to add or merge'),
      );
      await loadScopeData();
    } catch (err) {
      onError(errorMessageForUi(err));
    } finally {
      setTidyBusy(false);
    }
  };

  const isTeam = scope === 'team';
  const usedBytes = memories.reduce((sum, m) => sum + utf8Bytes(m.content), 0);
  const fill = Math.min(1, Math.max(memories.length / quota.max_items, usedBytes / quota.max_bytes));
  const caption = isTeam
    ? (zh ? '所有同事都能读到；同事自己只有首席总助可以写入。' : 'Every teammate can read this; only the chief assistant can write to it.')
    : (zh ? `仅 ${bot?.name ?? ''} 可见；超出上限的旧记忆会自动归档。` : `Only ${bot?.name ?? ''} sees this; older entries are archived automatically.`);

  return (
    <section className="@container/memory flex flex-col gap-4 text-base">
      {/* 用量：条数和字节哪个更接近上限，就按哪个画进度 */}
      <div>
        <div className="font-medium tabular-nums">
          {zh ? `${memories.length} / ${quota.max_items} 条` : `${memories.length} / ${quota.max_items} entries`}
          <span className="font-normal text-muted-foreground"> {zh ? `· ${usedBytes} / ${quota.max_bytes} 字节` : `· ${usedBytes} / ${quota.max_bytes} bytes`}</span>
        </div>
        <div
          role="progressbar" aria-label={zh ? '记忆用量' : 'Memory usage'}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill * 100)}
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted"
        >
          <div className={cn('h-full rounded-full transition-[width]', fill >= 0.85 ? 'bg-warning' : 'bg-link')} style={{ width: `${fill * 100}%` }} />
        </div>
        <p className="mt-1.5 mb-0 text-sm text-muted-foreground">{caption}</p>
      </div>

      {/* 操作：整理、流水是工具，写入是主操作；写入在弹窗里完成，不常驻占位 */}
      <div className="flex flex-wrap items-center gap-1">
        {/* ghost 按钮自带内边距；左移一点，让第一个图标和上方文字对齐 */}
        <div className="-ml-2 flex items-center gap-1">
          {!isTeam && (
            <Button type="button" size="sm" variant="ghost" disabled={tidyBusy} onClick={() => void handleManualTidy()}
              aria-label={tidyBusy ? (zh ? '正在整理' : 'Tidying') : (zh ? '立即整理' : 'Tidy now')}
              title={zh ? '立即扫描最近新增对话，自动提炼、合并或清理长期记忆（私聊空闲 45 秒也会自动执行）' : 'Scan recent chats now and tidy up long-term memory (also runs automatically after 45 s of idle)'}>
              <Sparkles data-icon="inline-start" />
              <span className="@max-[290px]/memory:hidden">
                {tidyBusy ? (zh ? '整理中…' : 'Tidying…') : (zh ? '立即整理' : 'Tidy now')}
              </span>
              <span className="hidden @max-[290px]/memory:inline">{tidyBusy ? (zh ? '整理中' : 'Tidying') : (zh ? '整理' : 'Tidy')}</span>
            </Button>
          )}
          <Button type="button" size="sm" variant={journalOpen ? 'secondary' : 'ghost'} aria-pressed={journalOpen} onClick={() => setJournalOpen((v) => !v)}
            aria-label={zh ? '流水/撤销' : 'History'}
            title={zh ? '查看变更流水并撤销' : 'View change history and undo'}>
            <History data-icon="inline-start" />
            {zh ? '流水/撤销' : 'History'}
          </Button>
        </div>
        <Button type="button" size="sm" className="ml-auto" onClick={() => { setWriteError(null); setWriting(true); }}
          aria-label={isTeam ? (zh ? '写入团队记忆' : 'Write team memory') : (zh ? '写入记忆' : 'Write memory')}>
          <Plus data-icon="inline-start" />
          {isTeam ? (zh ? '写入团队记忆' : 'Write team memory') : (zh ? '写入记忆' : 'Write memory')}
        </Button>
      </div>

      {/* 常驻记忆：无外框，只用细线分隔；操作按钮悬停时才出现 */}
      {memories.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground [&>svg]:size-5"><Brain /></span>
          <h3 className="m-0 text-lg font-semibold">
            {isTeam ? (zh ? '还没有团队记忆' : 'No team memory yet') : (zh ? `${bot?.name ?? ''} 还没有记忆` : `${bot?.name ?? 'This teammate'} has no memories yet`)}
          </h3>
          <p className="m-0 max-w-sm text-base leading-5 text-muted-foreground">
            {isTeam
              ? (zh ? '写下全员通用的约定，每位同事每轮对话都会读到。' : 'Write conventions that apply to everyone; every teammate reads them each turn.')
              : (zh ? '私聊结束 45 秒后会自动整理提炼，同事也会在对话里自己记下。也可以点「写入记忆」手动添加。' : 'Chats are tidied automatically 45 s after they end, and the teammate saves things itself. Use “Write memory” to add one yourself.')}
          </p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {memories.map((m) => (
            <li key={m.memory_id} className="group border-b border-border/60 py-2.5 last:border-b-0">
              {editingId === m.memory_id ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    rows={3}
                    aria-label={zh ? '改写记忆' : 'Edit memory'}
                    className="w-full rounded-lg border border-border bg-background p-2 text-base leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-sm tabular-nums', utf8Bytes(editingText) > 500 ? 'text-destructive' : 'text-muted-foreground')}>
                      {utf8Bytes(editingText)} / 500 {zh ? '字节' : 'bytes'}
                    </span>
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" variant="ghost" onClick={() => { setEditingId(null); setEditingText(''); }}>
                        {zh ? '取消' : 'Cancel'}
                      </Button>
                      <Button type="button" size="sm" disabled={busy || !editingText.trim() || utf8Bytes(editingText) > 500}
                        onClick={() => void handleSaveEdit(m.memory_id)}>
                        {zh ? '保存改写' : 'Save changes'}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="m-0 leading-5 break-words whitespace-pre-wrap text-foreground">{m.content}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
                    <span className="min-w-0 truncate">{ago(m.updated_at_ms ?? m.created_at_ms, zh)}</span>
                    <span className="flex-1" />
                    <div className={rowActions}>
                      <button type="button" className={rowAction} title={zh ? '改写' : 'Edit'} aria-label={zh ? '改写这条记忆' : 'Edit this memory'}
                        onClick={() => { setEditingId(m.memory_id); setEditingText(m.content); }}>
                        <Pencil />
                      </button>
                      <button type="button" className={cn(rowAction, 'hover:text-destructive')} disabled={busy}
                        title={zh ? '删除（可在流水里撤销）' : 'Delete (undo from History)'} aria-label={zh ? '删除这条记忆' : 'Delete this memory'}
                        onClick={() => void handleDelete(m.memory_id)}>
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* 已归档：默认折叠，不占常驻配额 */}
      {archivedCount > 0 && (
        <div className="border-t border-border/60 pt-1">
          <button
            type="button"
            aria-expanded={archivedOpen}
            onClick={() => setArchivedOpen((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between rounded-md border-0 bg-transparent py-2 text-left text-base text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="inline-flex items-center gap-2"><Archive className="size-3.5" />{zh ? `已归档 ${archivedCount} 条` : `${archivedCount} archived`}</span>
            {archivedOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
          {archivedOpen && (
            <>
              <p className="m-0 pb-1 text-sm text-muted-foreground">
                {zh ? '不占常驻配额；同事需要时会用 memory_recall 检索。' : 'Not counted toward the limit; teammates look them up with memory_recall when needed.'}
              </p>
              <ul className="m-0 flex list-none flex-col p-0">
                {archivedItems.map((m) => (
                  <li key={m.memory_id} className="group border-b border-border/60 py-2.5 last:border-b-0">
                    <p className="m-0 leading-5 break-words whitespace-pre-wrap text-muted-foreground">{m.content}</p>
                    <div className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
                      <span className="min-w-0 truncate">{ago(m.updated_at_ms ?? m.created_at_ms, zh)}</span>
                      <span className="flex-1" />
                      <div className={rowActions}>
                        <button type="button" className={cn(rowAction, 'hover:text-destructive')} disabled={busy}
                          title={zh ? '彻底删除' : 'Delete permanently'} aria-label={zh ? '彻底删除这条归档记忆' : 'Delete this archived memory permanently'}
                          onClick={() => void handleDelete(m.memory_id)}>
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {/* 变更流水：谁、什么时候、改了什么；新增 / 改写 / 删除都能一键撤销 */}
      {journalOpen && (
        <div className="overflow-hidden rounded-xl border border-border/60">
          <div className="flex items-baseline justify-between gap-2 border-b border-border/60 bg-muted/30 px-3 py-2">
            <span className="font-medium">{zh ? `最近变更 ${journal.length} 条` : `${journal.length} recent changes`}</span>
            <span className="text-sm text-muted-foreground">{zh ? '新增、改写、删除都能撤销' : 'Adds, edits and deletes can be undone'}</span>
          </div>
          {journal.length === 0 ? (
            <p className="m-0 p-4 text-center text-muted-foreground">{zh ? '还没有变更记录。' : 'No changes yet.'}</p>
          ) : (
            <ul className="m-0 max-h-72 list-none divide-y divide-border/60 overflow-y-auto p-0">
              {journal.map((j) => (
                <li key={j.journal_id} className="flex flex-col gap-1 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={cn('shrink-0 rounded-sm px-1.5 text-sm font-medium', OP_STYLE[j.op])}>
                      {({ add: zh ? '新增' : 'Added', replace: zh ? '改写' : 'Edited', remove: zh ? '删除' : 'Deleted', undo: zh ? '撤销' : 'Undone' } as Record<string, string>)[j.op] ?? j.op}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground tabular-nums">{who(j.actor, zh)} · {ago(j.created_at_ms, zh)}</span>
                    {j.op !== 'undo' && !j.undone ? (
                      <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void handleUndo(j.journal_id)}>
                        <RotateCcw data-icon="inline-start" />
                        {zh ? '撤销' : 'Undo'}
                      </Button>
                    ) : j.op !== 'undo' ? (
                      <span className="shrink-0 text-sm text-muted-foreground">{zh ? '已撤销' : 'Undone'}</span>
                    ) : null}
                  </div>
                  {j.before?.content && <div className="text-sm leading-5 break-words text-muted-foreground line-through">{j.before.content}</div>}
                  {j.after?.content && <div className="leading-5 break-words text-foreground">{j.after.content}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 写入记忆：按需弹出，写完即关，不再常驻占用面板高度 */}
      <Dialog open={writing} onOpenChange={(next) => { if (next) setWriting(true); else closeWrite(); }}>
        <DialogContent className="sm:max-w-[min(480px,92vw)]">
          <DialogHeader className="pr-8">
            <DialogTitle>{isTeam ? (zh ? '写入团队记忆' : 'Write team memory') : (zh ? '写入记忆' : 'Write memory')}</DialogTitle>
            <DialogDescription>
              {isTeam
                ? (zh ? '所有同事每轮对话都会读到这条记忆。' : 'Every teammate reads this on each turn.')
                : (zh ? `仅 ${bot?.name ?? ''} 在后续对话里会读到这条记忆。` : `Only ${bot?.name ?? 'This teammate'} reads this in later chats.`)}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveNew(e)} className="flex flex-col gap-3">
            <textarea
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              rows={4}
              autoFocus
              aria-label={zh ? '写入记忆' : 'Write a memory'}
              placeholder={isTeam
                ? (zh ? '写下全团队统一的仓库约定、汇报口径或技术栈规范（不要填密码或密钥）…' : 'Repo conventions, reporting style, stack rules for the whole team (no passwords or keys)…')
                : (zh ? '写下该岗位的长期经验、排障线索或个人偏好（单条 ≤ 500 字节，不要填密钥）…' : 'Long-term lessons, debugging hints or preferences for this role (≤ 500 bytes, no keys)…')}
              className="w-full resize-none rounded-lg border border-border bg-background p-2.5 text-base leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
            {writeError && (
              <p role="alert" className="m-0 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]">{writeError}</p>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className={cn('text-sm tabular-nums', newBytes > 500 ? 'text-destructive' : 'text-muted-foreground')}>
                {newBytes} / 500 {zh ? '字节' : 'bytes'}
              </span>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={closeWrite}>
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={busy || !newContent.trim() || newBytes > 500}>
                  {busy ? (zh ? '保存中…' : 'Saving…') : (isTeam ? (zh ? '写入团队记忆' : 'Write team memory') : (zh ? '写入记忆' : 'Write memory'))}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
