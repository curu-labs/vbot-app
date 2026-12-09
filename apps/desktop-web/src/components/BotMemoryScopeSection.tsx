import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotMemory, BotSummary, MemoryJournalEntry } from '../botClient.ts';

interface BotMemoryScopeSectionProps {
  bot: BotSummary;
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (err: string | null) => void;
}

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

const OP_LABELS: Record<string, string> = {
  add: '新增',
  replace: '改写',
  remove: '删除',
  undo: '撤销',
};

export function BotMemoryScopeSection({
  bot,
  controller,
  onStatus,
  onError,
}: BotMemoryScopeSectionProps) {
  const [scope, setScope] = useState<'bot' | 'team'>('bot');
  const [memories, setMemories] = useState<BotMemory[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [archivedItems, setArchivedItems] = useState<BotMemory[]>([]);
  const [quota, setQuota] = useState<{ max_items: number; max_bytes: number }>({
    max_items: 50,
    max_bytes: 4000,
  });

  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [journalOpen, setJournalOpen] = useState(false);
  const [journal, setJournal] = useState<MemoryJournalEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [tidyBusy, setTidyBusy] = useState(false);

  const loadScopeData = useCallback(async () => {
    try {
      const res = await controller.callCloudRpc<{
        memories?: BotMemory[];
        archived_count?: number;
        archived?: BotMemory[];
        quota?: { max_items: number; max_bytes: number };
      }>('bot.memories.list', {
        bot_id: bot.bot_id,
        scope,
        include_archived: archivedOpen,
      });
      setMemories(Array.isArray(res?.memories) ? res.memories : []);
      setArchivedCount(res?.archived_count ?? 0);
      if (archivedOpen) {
        setArchivedItems(Array.isArray(res?.archived) ? res.archived : []);
      }
      if (res?.quota) {
        setQuota(res.quota);
      }
      if (journalOpen) {
        const jRes = await controller.callCloudRpc<{ journal?: MemoryJournalEntry[] }>(
          'bot.memories.journal',
          {
            bot_id: bot.bot_id,
            scope,
            limit: 40,
          },
        );
        setJournal(Array.isArray(jRes?.journal) ? jRes.journal : []);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  }, [archivedOpen, bot.bot_id, controller, journalOpen, onError, scope]);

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

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await controller.callCloudRpc<{
        demoted?: number;
        duplicate?: boolean;
      }>('bot.memories.save', {
        bot_id: bot.bot_id,
        scope,
        content: newContent.trim(),
      });
      setNewContent('');
      if (res?.duplicate) {
        onStatus('已有相同内容，未重复记录');
      } else if ((res?.demoted ?? 0) > 0) {
        onStatus(
          `已保存；常驻区已满，较早的 ${res.demoted} 条旧记忆已自动移入归档（可在下方展开查看或由 Bot 用 memory_recall 检索）`,
        );
      } else {
        onStatus(scope === 'team' ? '已写入团队共享记忆' : '已写入个人长期记忆');
      }
      await loadScopeData();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (memoryId: string) => {
    if (!editingText.trim()) return;
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await controller.callCloudRpc<{ demoted?: number }>('bot.memories.replace', {
        bot_id: bot.bot_id,
        scope,
        memory_id: memoryId,
        content: editingText.trim(),
      });
      setEditingId(null);
      setEditingText('');
      if ((res?.demoted ?? 0) > 0) {
        onStatus(`已更新记忆；较早的 ${res.demoted} 条记忆已移入归档`);
      } else {
        onStatus('已更新记忆（可在变更流水中一键撤销）');
      }
      await loadScopeData();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (memoryId: string) => {
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      await controller.callCloudRpc('bot.memories.delete', {
        bot_id: bot.bot_id,
        scope,
        memory_id: memoryId,
      });
      onStatus('已删除记忆（可在变更流水中一键撤销）');
      await loadScopeData();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async (journalId: string) => {
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      await controller.callCloudRpc('bot.memories.undo', { journal_id: journalId });
      onStatus('已撤销该次记忆变更，恢复原有内容');
      await loadScopeData();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleManualTidy = async () => {
    setTidyBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await controller.callCloudRpc<{ applied?: number }>('bot.memories.tidy', {
        bot_id: bot.bot_id,
      });
      const n = res?.applied ?? 0;
      onStatus(
        n > 0
          ? `已从最新对话整理更新 ${n} 条长期记忆（可在变更流水查看并撤销）`
          : '已扫描最新对话，暂无需要新增或合并的长期记忆',
      );
      await loadScopeData();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setTidyBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      {/* Scope Switcher: Personal (`bot`) vs Team (`team`) */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5 text-2xs">
        <button
          type="button"
          onClick={() => {
            setScope('bot');
            setEditingId(null);
          }}
          className={cn(
            'rounded-md py-1.5 font-medium transition-colors',
            scope === 'bot'
              ? 'bg-background text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          个人记忆 ({scope === 'bot' ? `${memories.length}/${quota.max_items}` : '专属'})
        </button>
        <button
          type="button"
          onClick={() => {
            setScope('team');
            setEditingId(null);
          }}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded-md py-1.5 font-medium transition-colors',
            scope === 'team'
              ? 'bg-background text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Users className="size-3" />
          <span>团队共享 ({scope === 'team' ? `${memories.length}/${quota.max_items}` : '全员可读'})</span>
        </button>
      </div>

      {/* Scope Caption + Auto-Tidy & Journal Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-2xs text-muted-foreground">
          {scope === 'bot'
            ? `仅 ${bot.name} 可见（上限 ${quota.max_items} 条 / ${quota.max_bytes}B，超量自动归档）`
            : `你的所有 Bot 均可读；Bot 侧仅首席总助可写（上限 ${quota.max_items} 条 / ${quota.max_bytes}B）`}
        </span>
        <div className="flex items-center gap-1">
          {scope === 'bot' && (
            <button
              type="button"
              disabled={tidyBusy}
              onClick={() => void handleManualTidy()}
              className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary hover:bg-primary/20 disabled:opacity-50"
              title="立即扫描最近新增对话，自动提炼、合并或清理长期记忆（私聊空闲 45 秒也会自动执行）"
            >
              <Sparkles className="size-2.5" />
              <span>{tidyBusy ? '整理中…' : '立即整理'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setJournalOpen((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-2xs font-medium transition-colors',
              journalOpen
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground',
            )}
          >
            <History className="size-2.5" />
            <span>流水/撤销</span>
          </button>
        </div>
      </div>

      {/* Add Memory Form */}
      <form onSubmit={(e) => void handleSaveNew(e)} className="space-y-1.5">
        <textarea
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          rows={2}
          placeholder={
            scope === 'team'
              ? '记录全团队统一的仓库约定、汇报口径或技术栈规范（严禁填写密码或 API 密钥）…'
              : '记录该岗位的长期经验、排障线索或个人偏好（单条 ≤ 500 字节，严禁填写密钥）…'
          }
          className="w-full rounded-lg border border-border bg-background p-2 text-xs text-foreground"
        />
        <div className="flex items-center justify-between">
          <span
            className={cn(
              'font-mono text-2xs',
              newBytes > 500 ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {newBytes} / 500 bytes
          </span>
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={busy || !newContent.trim() || newBytes > 500}
          >
            <Plus className="mr-1 size-3" />
            写入{scope === 'team' ? '团队记忆' : '个人记忆'}
          </Button>
        </div>
      </form>

      {/* Active (`hot`) Memories List */}
      <div className="space-y-1.5">
        {memories.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted-foreground">
            {scope === 'team'
              ? '暂无团队共享记忆。写入后同一账号下所有 AI 同事每轮都会共享此背景。'
              : '暂无常驻个人记忆。私聊结束后 45 秒会自动整理提炼，同事也可调用 memory_save 自主记录。'}
          </p>
        ) : (
          memories.map((m) => (
            <div
              key={m.memory_id}
              className="space-y-1.5 rounded-lg border border-border bg-background p-2.5"
            >
              {editingId === m.memory_id ? (
                <div className="space-y-1.5">
                  <textarea
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    rows={2}
                    className="w-full rounded-md border border-border bg-background p-1.5 text-xs"
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingId(null);
                        setEditingText('');
                      }}
                    >
                      取消
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || !editingText.trim() || utf8Bytes(editingText) > 500}
                      onClick={() => void handleSaveEdit(m.memory_id)}
                    >
                      保存改写
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="m-0 whitespace-pre-wrap leading-relaxed text-foreground">
                      {m.content}
                    </p>
                    <div className="font-mono text-2xs text-muted-foreground">
                      {m.memory_id}
                      {m.actor ? ` · ${m.actor}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(m.memory_id);
                        setEditingText(m.content);
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="改写该条记忆"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(m.memory_id)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                      title="删除该条记忆"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Archived (`cold`) Expandable Panel (`VBOT-1`) */}
      {archivedCount > 0 && (
        <div className="rounded-lg border border-border bg-muted/20">
          <button
            type="button"
            onClick={() => setArchivedOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-left text-2xs font-medium text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <Archive className="size-3.5 text-amber-500" />
              <span>已归档旧记忆（{archivedCount} 条 · 未占常驻配额，Bot 可用 memory_recall 检索）</span>
            </span>
            {archivedOpen ? (
              <ChevronDown className="size-3.5 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-3.5 text-muted-foreground" />
            )}
          </button>
          {archivedOpen && (
            <div className="space-y-1.5 border-t border-border p-2.5">
              {archivedItems.map((m) => (
                <div
                  key={m.memory_id}
                  className="flex items-start justify-between gap-2 rounded-md border border-border bg-background p-2"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="m-0 whitespace-pre-wrap leading-relaxed text-foreground">
                      {m.content}
                    </p>
                    <div className="font-mono text-2xs text-muted-foreground">
                      {m.memory_id} · 已归档
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(m.memory_id)}
                    className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                    title="彻底删除该条归档记忆"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Undoable Change Journal Panel (`VBOT-2`) */}
      {journalOpen && (
        <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-semibold text-foreground">
              最近记忆变更流水（{journal.length} 条）
            </span>
            <span className="text-2xs text-muted-foreground">新增 / 改写 / 删除均可一键撤销</span>
          </div>
          {journal.length === 0 ? (
            <p className="m-0 py-2 text-center text-2xs text-muted-foreground">暂无变更记录</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {journal.map((j) => (
                <div
                  key={j.journal_id}
                  className="space-y-1 rounded-lg border border-border bg-background p-2 text-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.2 font-medium',
                          j.op === 'add' && 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                          j.op === 'replace' && 'bg-primary/15 text-primary',
                          j.op === 'remove' && 'bg-destructive/15 text-destructive',
                          j.op === 'undo' && 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                        )}
                      >
                        {OP_LABELS[j.op] || j.op}
                      </span>
                      <span className="font-mono text-muted-foreground">{j.actor || 'user'}</span>
                      <span className="text-muted-foreground">
                        {new Date(j.created_at_ms).toLocaleTimeString()}
                      </span>
                    </div>
                    {j.op !== 'undo' && !j.undone ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUndo(j.journal_id)}
                        className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:bg-primary/20 disabled:opacity-50"
                      >
                        <RotateCcw className="size-2.5" />
                        <span>撤销</span>
                      </button>
                    ) : j.op !== 'undo' && j.undone ? (
                      <span className="text-muted-foreground">已撤销</span>
                    ) : null}
                  </div>
                  {j.before?.content && (
                    <div className="line-through text-muted-foreground">旧：{j.before.content}</div>
                  )}
                  {j.after?.content && (
                    <div className="text-foreground">新：{j.after.content}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
