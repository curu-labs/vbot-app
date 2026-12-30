import { useEffect, useState } from 'react';
import { Brain, ChevronRight } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { BotSummary } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import type { BotMemory } from '../api/types.ts';
import { memoryApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';

/** 当前对话里刚更新的一条记忆；弹窗列出同作用域的记忆并高亮它。 */
export interface MemoryUpdate {
  scope: 'bot' | 'team';
  memoryId: string;
}

const MAX_MEMORY_BYTES = 500;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function scopeTitle(scope: 'bot' | 'team', zh: boolean): string {
  return scope === 'team'
    ? (zh ? '团队共享记忆' : 'Team shared memory')
    : (zh ? '记忆' : 'Memory');
}

export function MemoryUpdateNotice({ update, onOpen }: { update: MemoryUpdate; onOpen: () => void }) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <button
      type="button"
      data-slot="memory-update-notice"
      onClick={onOpen}
      className="mx-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Brain className="size-3.5" aria-hidden />
      <span>
        {zh ? `${scopeTitle(update.scope, zh)}已更新，` : `${scopeTitle(update.scope, zh)} updated. `}
        <span className="text-link">{zh ? '点击查看' : 'View'}</span>
      </span>
    </button>
  );
}

interface MemoryUpdateDialogProps {
  update: MemoryUpdate;
  bot: BotSummary;
  controller: CloudBotBridgeController;
  open: boolean;
  onClose: () => void;
}

export function MemoryUpdateDialog({ update, bot, controller, open, onClose }: MemoryUpdateDialogProps) {
  const zh = useI18n().language.startsWith('zh');
  const [memories, setMemories] = useState<BotMemory[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedId(null);
    setDraft(null);
    setStatus(null);
    setError(null);
    setLoading(true);
    const request = update.scope === 'team'
      ? memoryApi.listTeamMemories(controller.api)
      : memoryApi.listBotMemories(controller.api, bot.bot_id);
    request
      .then((res) => setMemories(Array.isArray(res?.memories) ? res.memories : []))
      .catch((err) => setError(errorMessageForUi(err)))
      .finally(() => setLoading(false));
  }, [open, update.scope, update.memoryId, bot.bot_id, controller]);

  const selected = memories.find((m) => m.memory_id === selectedId) ?? null;
  const bytes = draft === null ? 0 : utf8Bytes(draft);
  const canSave = Boolean(selectedId) && Boolean(draft?.trim()) && bytes <= MAX_MEMORY_BYTES;

  const save = async () => {
    if (!selectedId || !draft || !canSave) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const content = draft.trim();
      if (update.scope === 'team') {
        await memoryApi.replaceTeamMemory(controller.api, selectedId, content);
      } else {
        await memoryApi.replaceBotMemory(controller.api, bot.bot_id, selectedId, content);
      }
      setMemories((prev) => prev.map((m) => (m.memory_id === selectedId ? { ...m, content, updated_at_ms: Date.now() } : m)));
      setDraft(null);
      setStatus(zh ? '已保存' : 'Saved');
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        data-slot="memory-update-dialog"
        className="flex max-h-[min(90dvh,700px)] flex-col gap-0 overflow-hidden rounded-[15px] p-0 shadow-pop sm:max-w-[min(600px,92vw)]"
      >
        <DialogTitle className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border py-3 pr-12 pl-5 text-[length:calc(15px*var(--vc-font-scale,1))] font-medium">
          <Brain className="size-4 text-muted-foreground" />
          {scopeTitle(update.scope, zh)}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {zh ? '这些记忆会随每次对话提供给同事，你可以查看或改写。' : 'These memories are given to the teammate on every turn; you can view or edit them.'}
        </DialogDescription>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {selected ? (
            <div className="flex flex-col gap-3 px-2 py-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <Brain className="size-3.5" aria-hidden />
                {scopeTitle(update.scope, zh)}
              </div>
              {status && <p role="status" className="m-0 text-sm text-success">{status}</p>}
              {draft === null ? (
                <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground">{selected.content}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={5}
                    aria-label={zh ? '编辑这条记忆' : 'Edit this memory'}
                    className="w-full resize-none rounded-lg border border-border bg-background p-2.5 text-base leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-sm tabular-nums', bytes > MAX_MEMORY_BYTES ? 'text-destructive' : 'text-muted-foreground')}>
                      {bytes} / {MAX_MEMORY_BYTES} {zh ? '字节' : 'bytes'}
                    </span>
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setDraft(null); setError(null); }}>
                        {zh ? '取消' : 'Cancel'}
                      </Button>
                      <Button type="button" size="sm" disabled={busy || !canSave} onClick={() => void save()}>
                        {busy ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存' : 'Save')}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
              {error && <p role="alert" className="m-0 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]">{error}</p>}
            </div>
          ) : (
            <>
              {error && <p role="alert" className="m-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]">{error}</p>}
              {loading ? (
                <p className="m-0 px-2 py-3 text-sm text-muted-foreground">{zh ? '加载中…' : 'Loading…'}</p>
              ) : memories.length === 0 ? (
                error ? null : <p className="m-0 px-2 py-3 text-sm text-muted-foreground">{zh ? '没有记忆' : 'No memories'}</p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {memories.map((m) => (
                    <li key={m.memory_id}>
                      <button
                        type="button"
                        onClick={() => { setSelectedId(m.memory_id); setDraft(null); setStatus(null); setError(null); }}
                        className={cn(
                          'group flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-2 text-left text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                          m.memory_id === update.memoryId && 'font-semibold',
                        )}
                      >
                        <Brain className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{m.content}</span>
                        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-border px-5 py-3">
          {selected && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setSelectedId(null); setDraft(null); setStatus(null); setError(null); }}>
              {zh ? '返回' : 'Back'}
            </Button>
          )}
          {selected && draft === null && (
            <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(selected.content); setStatus(null); setError(null); }}>
              {zh ? '编辑' : 'Edit'}
            </Button>
          )}
          <span className="flex-1" />
          <Button type="button" size="sm" variant="outline" onClick={onClose}>{zh ? '关闭' : 'Close'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
