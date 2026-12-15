import { useEffect, useMemo, useState } from 'react';
import { Link2, Share2, Sparkles, Upload, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  BotSharePreviewInfo,
  BotSummary,
  BotTemplate,
  CreateBotParams,
  GrokLinkPreviewInfo,
} from '../botClient.ts';

interface BotImportModalProps {
  open: boolean;
  controller: CloudBotBridgeController;
  templates: BotTemplate[];
  onClose: () => void;
  onRefreshTemplates?: () => Promise<void> | void;
  onCreateFromTemplate: (input: CreateBotParams) => Promise<BotSummary>;
  onImportSpec: (rawJson: string, includeChats?: boolean) => Promise<BotSummary>;
  onImportShareCode: (code: string, includeChats?: boolean) => Promise<BotSummary>;
  onImportGrokLink: (link: string) => Promise<BotSummary>;
  onOpenCursorConnect?: () => void;
}

type ImportTab = 'template' | 'share' | 'file' | 'grok';

const TABS: Array<{ id: ImportTab; label: string; icon: typeof Share2 }> = [
  { id: 'template', label: '岗位模板', icon: Sparkles },
  { id: 'share', label: '分享码', icon: Share2 },
  { id: 'file', label: '导出文件', icon: Upload },
  { id: 'grok', label: 'Grok 链接', icon: Link2 },
];

// 项目组件库没有 textarea，这里复用 Input 的外观（同 BotCreatorModal）
const TEXTAREA =
  'w-full min-w-0 rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

const SHARE_CODE_RE =/^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** 允许用户省略连字符或带空格粘贴：K7WQ9M2P → K7WQ-9M2P。 */
function normalizeShareCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : raw.trim().toUpperCase();
}

const errText = (e: unknown) => `导入失败：${e instanceof Error ? e.message : String(e)}`;

interface SpecInfo {
  name: string;
  avatar?: string;
  role: string;
  summary: string;
  skillsCount: number;
  memoriesCount: number;
  chatMsgs: number;
}

/** 本地解析岗位包：返回预览，或可直接展示给用户的错误原因。 */
function parseSpec(raw: string): { info: SpecInfo } | { error: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { error: '内容不是有效的 JSON，请确认选择的是导出的岗位包文件' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.name !== 'string' || !parsed.name) {
    return { error: '这不是岗位包：缺少 name 字段' };
  }
  const chats = Array.isArray(parsed.vcoder_chats) ? (parsed.vcoder_chats as Array<{ messages?: unknown[] }>) : [];
  return {
    info: {
      name: parsed.name,
      avatar: (parsed.avatar as string) || '🤖',
      role: (parsed.role as string) || 'general',
      summary: (parsed.description as string) || (parsed.instructions as string) || '',
      skillsCount: Array.isArray(parsed.skills) ? parsed.skills.length : 0,
      memoriesCount: Array.isArray(parsed.memories) ? parsed.memories.length : 0,
      chatMsgs: chats.reduce((sum, s) => sum + (Array.isArray(s?.messages) ? s.messages.length : 0), 0),
    },
  };
}

function PreviewCard({
  avatar,
  name,
  badge,
  skills,
  memories,
  summary,
  children,
}: {
  avatar?: string;
  name: string;
  badge?: string;
  skills: number;
  memories: number;
  summary?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
        <span className="text-base">{avatar || '🤖'}</span>
        <span>{name}</span>
        {badge && (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">{badge}</span>
        )}
        <span className="text-2xs text-muted-foreground">
          {skills} 项技能，{memories} 条记忆
        </span>
      </div>
      {summary && <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">{summary}</p>}
      {children}
    </div>
  );
}

function ChatsCheckbox({ count, checked, onChange }: { count: number; checked: boolean; onChange: (v: boolean) => void }) {
  if (count <= 0) return null;
  return (
    <label className="flex items-center gap-1.5 pt-0.5 text-2xs text-foreground">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>同时导入附带的 {count} 条聊天记录</span>
    </label>
  );
}

/** 导入 bot：从分享码或导出文件导入岗位模板（新建见 BotCreatorModal）。 */
export function BotImportModal({
  open,
  controller,
  templates,
  onClose,
  onRefreshTemplates,
  onCreateFromTemplate,
  onImportSpec,
  onImportShareCode,
  onImportGrokLink,
  onOpenCursorConnect,
}: BotImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('template');
  const [shareCode, setShareCode] = useState('');
  const [sharePreview, setSharePreview] = useState<BotSharePreviewInfo | null>(null);
  const [includeShareChats, setIncludeShareChats] = useState(true);
  const [specJson, setSpecJson] = useState('');
  const [fileName, setFileName] = useState('');
  const [includeSpecChats, setIncludeSpecChats] = useState(true);
  const [grokLink, setGrokLink] = useState('');
  const [grokPreview, setGrokPreview] = useState<GrokLinkPreviewInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErr(null);
      void onRefreshTemplates?.();
    }
  }, [open, onRefreshTemplates]);

  // 与 BotCreatorModal 一致：Esc 关闭（输入法组词中不算）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const spec = useMemo(() => parseSpec(specJson), [specJson]);
  const normalizedCode = normalizeShareCode(shareCode);
  const shareCodeValid = SHARE_CODE_RE.test(normalizedCode);

  if (!open) return null;

  /** 统一的「忙碌 + 错误」包装；成功返回 true。 */
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      setErr(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (next: ImportTab) => {
    setTab(next);
    setErr(null);
  };

  const importTemplate = async (tpl: BotTemplate) => {
    if (await run(() => onCreateFromTemplate({ template_id: tpl.template_id }).then(() => undefined))) onClose();
  };

  const guardShareCode = (): boolean => {
    if (shareCodeValid) return true;
    setErr('分享码格式不正确，应为 8 位字母或数字（XXXX-XXXX）');
    return false;
  };

  const previewShare = () => {
    if (!guardShareCode()) return;
    void run(async () => {
      setSharePreview(await controller.callCloudRpc<BotSharePreviewInfo>('bot.share.preview', { code: normalizedCode }));
    });
  };

  const importShare = async () => {
    if (!guardShareCode()) return;
    if (await run(() => onImportShareCode(normalizedCode, includeShareChats).then(() => undefined))) {
      setShareCode('');
      setSharePreview(null);
      onClose();
    }
  };

  const onPickFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    try {
      setSpecJson(await f.text());
      setFileName(f.name);
    } catch {
      setErr(`导入失败：无法读取文件 ${f.name}`);
    }
  };

  const importSpec = async () => {
    if (!spec || 'error' in spec) return;
    if (await run(() => onImportSpec(specJson.trim(), includeSpecChats).then(() => undefined))) {
      setSpecJson('');
      setFileName('');
      onClose();
    }
  };

  const previewGrok = () =>
    run(async () => {
      setGrokPreview(await controller.callCloudRpc<GrokLinkPreviewInfo>('grok.preview', { link: grokLink.trim() }));
    });

  const importGrok = async () => {
    let needAuth = false;
    const ok = await run(async () => {
      const prev = await controller.callCloudRpc<GrokLinkPreviewInfo>('grok.preview', { link: grokLink.trim() });
      if (prev?.need_cursor_auth) {
        setGrokPreview(prev);
        needAuth = true;
        return;
      }
      await onImportGrokLink(grokLink.trim());
    });
    if (ok && !needAuth) {
      setGrokLink('');
      setGrokPreview(null);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="导入 AI 同事"
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Upload className="size-4 text-primary" />
            <h2 className="m-0 text-sm font-medium">导入 AI 同事</h2>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="关闭" onClick={onClose}>
            <X />
          </Button>
        </header>

        <div role="tablist" aria-label="导入来源" className="flex gap-1 border-b border-border px-5 pt-2">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`import-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="import-panel"
              onClick={() => switchTab(id)}
              className={cn(
                '-mb-px inline-flex items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50',
                tab === id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div
          id="import-panel"
          role="tabpanel"
          aria-labelledby={`import-tab-${tab}`}
          className="flex-1 space-y-4 overflow-y-auto p-5"
        >
          {err && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground"
            >
              {err}
            </div>
          )}

          {/* 主工作区固定为云端持久办公电脑，模板同样经 bot.create 创建。 */}
          {tab === 'template' && (
            <div className="space-y-2.5">
              <p className="m-0 text-xs text-muted-foreground">官方精品岗位模板，点击即可一键启用。</p>
              {templates.length === 0 ? (
                <p className="m-0 rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  暂无可用的官方岗位模板，可改用分享码或导出文件导入。
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.template_id}
                      type="button"
                      disabled={busy}
                      onClick={() => void importTemplate(tpl)}
                      className="flex flex-col items-start rounded-xl border border-border bg-card p-3.5 text-left outline-none transition hover:border-primary/50 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <span className="text-lg">{tpl.avatar}</span>
                          <span>{tpl.name}</span>
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                          {tpl.role}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{tpl.tagline}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'share' && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && shareCode.trim()) void importShare();
              }}
            >
              <p className="m-0 text-xs text-muted-foreground">输入同事分享给你的 8 位分享码，可以先预览再导入。</p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={shareCode}
                  onChange={(e) => {
                    setShareCode(e.target.value.toUpperCase());
                    setSharePreview(null);
                  }}
                  placeholder="K7WQ-9M2P"
                  aria-label="分享码"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 flex-1 text-center font-mono text-lg tracking-[0.3em] uppercase placeholder:tracking-[0.3em] md:text-lg"
                />
                <Button type="button" variant="secondary" disabled={busy || !shareCode.trim()} onClick={previewShare}>
                  预览
                </Button>
                <Button type="submit" disabled={busy || !shareCode.trim()}>
                  导入
                </Button>
              </div>
              {sharePreview && (
                <PreviewCard
                  avatar={sharePreview.package.avatar}
                  name={sharePreview.package.name}
                  badge={sharePreview.package.role}
                  skills={sharePreview.package.skills?.length ?? 0}
                  memories={sharePreview.package.memories?.length ?? 0}
                  summary={sharePreview.package.description || sharePreview.package.instructions}
                >
                  <ChatsCheckbox
                    count={sharePreview.chat_messages ?? 0}
                    checked={includeShareChats}
                    onChange={setIncludeShareChats}
                  />
                </PreviewCard>
              )}
            </form>
          )}

          {tab === 'file' && (
            <div className="space-y-2.5">
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void onPickFile(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                  dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-accent/40',
                )}
              >
                <Upload className="size-4 text-muted-foreground" />
                <span className="text-xs font-medium">{fileName || '选择导出的 .json 文件，或拖到这里'}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    void onPickFile(e.target.files?.[0]);
                    e.target.value = ''; // 允许重新选择同一个文件
                  }}
                />
              </label>
              <textarea
                value={specJson}
                onChange={(e) => {
                  setSpecJson(e.target.value);
                  setFileName('');
                }}
                rows={5}
                aria-label="或直接粘贴导出内容"
                placeholder='或直接粘贴内容：{"format":"vcoderbot.grok/1","name":"..."}'
                className={TEXTAREA}
              />
              <p className="m-0 text-2xs text-muted-foreground">导入后的例行任务默认暂停，试跑验证后再开启。</p>
              {spec && 'error' in spec && (
                <p role="alert" className="m-0 text-xs text-destructive">
                  {spec.error}
                </p>
              )}
              {spec && 'info' in spec && (
                <PreviewCard
                  avatar={spec.info.avatar}
                  name={spec.info.name}
                  badge={spec.info.role}
                  skills={spec.info.skillsCount}
                  memories={spec.info.memoriesCount}
                  summary={spec.info.summary}
                >
                  <ChatsCheckbox count={spec.info.chatMsgs} checked={includeSpecChats} onChange={setIncludeSpecChats} />
                </PreviewCard>
              )}
              <div className="flex justify-end">
                <Button type="button" disabled={busy || !spec || 'error' in spec} onClick={() => void importSpec()}>
                  导入
                </Button>
              </div>
            </div>
          )}

          {tab === 'grok' && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && grokLink.trim() && !grokPreview?.need_cursor_auth) void importGrok();
              }}
            >
              <p className="m-0 text-xs text-muted-foreground">粘贴 x.ai/bot/、grokbot:// 或市场里的岗位链接。</p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={grokLink}
                  onChange={(e) => {
                    setGrokLink(e.target.value);
                    setGrokPreview(null);
                  }}
                  placeholder="https://x.ai/bot/... 或 grokbot://..."
                  aria-label="Grok 链接"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 flex-1 font-mono text-xs md:text-xs"
                />
                <Button type="button" variant="secondary" disabled={busy || !grokLink.trim()} onClick={() => void previewGrok()}>
                  预览
                </Button>
                <Button type="submit" disabled={busy || !grokLink.trim() || Boolean(grokPreview?.need_cursor_auth)}>
                  导入
                </Button>
              </div>
              {grokPreview?.need_cursor_auth && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                  <span className="text-amber-700 dark:text-amber-300">
                    {grokPreview.message || '请先连接你的 Cursor 账号后再导入 Grok 岗位链接'}
                  </span>
                  {onOpenCursorConnect && (
                    <Button type="button" size="sm" variant="secondary" onClick={onOpenCursorConnect}>
                      去连接 Cursor 账号
                    </Button>
                  )}
                </div>
              )}
              {grokPreview && !grokPreview.need_cursor_auth && grokPreview.package && (
                <PreviewCard
                  avatar={grokPreview.package.avatar}
                  name={grokPreview.package.name}
                  badge={grokPreview.card?.creator ? `作者 ${grokPreview.card.creator}` : undefined}
                  skills={grokPreview.package.skills?.length ?? 0}
                  memories={grokPreview.package.memories?.length ?? 0}
                  summary={grokPreview.package.description || grokPreview.package.instructions}
                />
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
