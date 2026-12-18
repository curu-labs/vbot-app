import { useEffect, useMemo, useState } from 'react';
import { Link2, Share2, Sparkles, Upload, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { botsApi, integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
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

const TABS: Array<{ id: ImportTab; label: string; labelEn: string; icon: typeof Share2 }> = [
  { id: 'template', label: '岗位模板', labelEn: 'Role templates', icon: Sparkles },
  { id: 'share', label: '分享码', labelEn: 'Share code', icon: Share2 },
  { id: 'file', label: '导出文件', labelEn: 'Export file', icon: Upload },
  { id: 'grok', label: 'Grok 链接', labelEn: 'Grok link', icon: Link2 },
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

const errText = (e: unknown, zh: boolean) => `${zh ? '导入失败：' : 'Import failed: '}${errorMessageForUi(e)}`;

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
function parseSpec(raw: string, zh: boolean): { info: SpecInfo } | { error: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { error: zh ? '内容不是有效的 JSON，请确认选择的是导出的岗位包文件' : 'Not valid JSON. Make sure you picked an exported role package file.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.name !== 'string' || !parsed.name) {
    return { error: zh ? '这不是岗位包：缺少 name 字段' : 'Not a role package: missing the name field' };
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
  const zh = useI18n().language.startsWith('zh');
  return (
    <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
        <span className="text-base">{avatar || '🤖'}</span>
        <span>{name}</span>
        {badge && (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">{badge}</span>
        )}
        <span className="text-2xs text-muted-foreground">
          {zh ? `${skills} 项技能，${memories} 条记忆` : `${skills} skills, ${memories} memories`}
        </span>
      </div>
      {summary && <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">{summary}</p>}
      {children}
    </div>
  );
}

function ChatsCheckbox({ count, checked, onChange }: { count: number; checked: boolean; onChange: (v: boolean) => void }) {
  const zh = useI18n().language.startsWith('zh');
  if (count <= 0) return null;
  return (
    <label className="flex items-center gap-1.5 pt-0.5 text-2xs text-foreground">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{zh ? `同时导入附带的 ${count} 条聊天记录` : `Also import the ${count} attached chat messages`}</span>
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
  const zh = useI18n().language.startsWith('zh');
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

  const spec = useMemo(() => parseSpec(specJson, zh), [specJson, zh]);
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
      setErr(errText(e, zh));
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
    setErr(zh ? '分享码格式不正确，应为 8 位字母或数字（XXXX-XXXX）' : 'Invalid share code. It should be 8 letters or digits (XXXX-XXXX).');
    return false;
  };

  const previewShare = () => {
    if (!guardShareCode()) return;
    void run(async () => {
      setSharePreview(await botsApi.previewBotShare(controller.api, normalizedCode));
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
      setErr(zh ? `导入失败：无法读取文件 ${f.name}` : `Import failed: couldn't read file ${f.name}`);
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
      setGrokPreview(await integrationsApi.previewGrokImport(controller.api, grokLink.trim()));
    });

  const importGrok = async () => {
    let needAuth = false;
    const ok = await run(async () => {
      const prev = await integrationsApi.previewGrokImport(controller.api, grokLink.trim());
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
        aria-label={zh ? '导入 AI 同事' : 'Import AI teammate'}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Upload className="size-4 text-primary" />
            <h2 className="m-0 text-sm font-medium">{zh ? '导入 AI 同事' : 'Import AI teammate'}</h2>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={zh ? '关闭' : 'Close'} onClick={onClose}>
            <X />
          </Button>
        </header>

        <div role="tablist" aria-label={zh ? '导入来源' : 'Import source'} className="flex gap-1 border-b border-border px-5 pt-2">
          {TABS.map(({ id, label, labelEn, icon: Icon }) => (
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
              {zh ? label : labelEn}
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
              <p className="m-0 text-xs text-muted-foreground">{zh ? '官方精品岗位模板，点击即可一键启用。' : 'Official role templates. Click one to enable it.'}</p>
              {templates.length === 0 ? (
                <p className="m-0 rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  {zh ? '暂无可用的官方岗位模板，可改用分享码或导出文件导入。' : 'No official role templates available. Try importing with a share code or an export file.'}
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
              <p className="m-0 text-xs text-muted-foreground">{zh ? '输入同事分享给你的 8 位分享码，可以先预览再导入。' : 'Enter the 8-character share code a teammate sent you. You can preview before importing.'}</p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={shareCode}
                  onChange={(e) => {
                    setShareCode(e.target.value.toUpperCase());
                    setSharePreview(null);
                  }}
                  placeholder="K7WQ-9M2P"
                  aria-label={zh ? '分享码' : 'Share code'}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 flex-1 text-center font-mono text-lg tracking-[0.3em] uppercase placeholder:tracking-[0.3em] md:text-lg"
                />
                <Button type="button" variant="secondary" disabled={busy || !shareCode.trim()} onClick={previewShare}>
                  {zh ? '预览' : 'Preview'}
                </Button>
                <Button type="submit" disabled={busy || !shareCode.trim()}>
                  {zh ? '导入' : 'Import'}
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
                <span className="text-xs font-medium">{fileName || (zh ? '选择导出的 .json 文件，或拖到这里' : 'Choose an exported .json file, or drop it here')}</span>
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
                aria-label={zh ? '或直接粘贴导出内容' : 'Or paste the exported content directly'}
                placeholder={zh ? '或直接粘贴内容：{"format":"vcoderbot.grok/1","name":"..."}' : 'Or paste the content directly: {"format":"vcoderbot.grok/1","name":"..."}'}
                className={TEXTAREA}
              />
              <p className="m-0 text-2xs text-muted-foreground">{zh ? '导入后的例行任务默认暂停，试跑验证后再开启。' : 'Imported routines are paused by default. Run a test first, then turn them on.'}</p>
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
                  {zh ? '导入' : 'Import'}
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
              <p className="m-0 text-xs text-muted-foreground">{zh ? '粘贴 x.ai/bot/、grokbot:// 或市场里的岗位链接。' : 'Paste an x.ai/bot/ link, a grokbot:// link, or a role link from the marketplace.'}</p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={grokLink}
                  onChange={(e) => {
                    setGrokLink(e.target.value);
                    setGrokPreview(null);
                  }}
                  placeholder={zh ? 'https://x.ai/bot/... 或 grokbot://...' : 'https://x.ai/bot/... or grokbot://...'}
                  aria-label={zh ? 'Grok 链接' : 'Grok link'}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 flex-1 font-mono text-xs md:text-xs"
                />
                <Button type="button" variant="secondary" disabled={busy || !grokLink.trim()} onClick={() => void previewGrok()}>
                  {zh ? '预览' : 'Preview'}
                </Button>
                <Button type="submit" disabled={busy || !grokLink.trim() || Boolean(grokPreview?.need_cursor_auth)}>
                  {zh ? '导入' : 'Import'}
                </Button>
              </div>
              {grokPreview?.need_cursor_auth && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                  <span className="text-amber-700 dark:text-amber-300">
                    {grokPreview.message || (zh ? '请先连接你的 Cursor 账号后再导入 Grok 岗位链接' : 'Connect your Cursor account before importing a Grok role link')}
                  </span>
                  {onOpenCursorConnect && (
                    <Button type="button" size="sm" variant="secondary" onClick={onOpenCursorConnect}>
                      {zh ? '去连接 Cursor 账号' : 'Connect Cursor account'}
                    </Button>
                  )}
                </div>
              )}
              {grokPreview && !grokPreview.need_cursor_auth && grokPreview.package && (
                <PreviewCard
                  avatar={grokPreview.package.avatar}
                  name={grokPreview.package.name}
                  badge={grokPreview.card?.creator ? (zh ? `作者 ${grokPreview.card.creator}` : `By ${grokPreview.card.creator}`) : undefined}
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
