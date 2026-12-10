import { useEffect, useMemo, useState } from 'react';
import { Link2, Share2, Sparkles, Upload, UserPlus, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  BotSharePreviewInfo,
  BotSummary,
  BotTemplate,
  CreateBotParams,
  GrokLinkPreviewInfo,
  MachineStatusInfo,
} from '../botClient.ts';

interface BotCreatorModalProps {
  open: boolean;
  templates: BotTemplate[];
  machineInfo: MachineStatusInfo | null;
  controller?: CloudBotBridgeController;
  onClose: () => void;
  onRefreshTemplates?: () => Promise<void> | void;
  onCreate: (input: CreateBotParams) => Promise<BotSummary>;
  onImportSpec?: (rawJson: string, includeChats?: boolean, runnerId?: string) => Promise<BotSummary>;
  onImportShareCode?: (code: string, runnerId?: string, includeChats?: boolean) => Promise<BotSummary>;
  onImportGrokLink?: (link: string, runnerId?: string) => Promise<BotSummary>;
  onOpenCursorConnect?: () => void;
}

const AVATAR_CHOICES = ['🤖', '👑', '🛠️', '🔍', '📡', '⚡', '🧭', '📊'];

export function BotCreatorModal({
  open,
  templates,
  machineInfo,
  controller,
  onClose,
  onRefreshTemplates,
  onCreate,
  onImportSpec,
  onImportShareCode,
  onImportGrokLink,
  onOpenCursorConnect,
}: BotCreatorModalProps) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('🤖');
  const [instructions, setInstructions] = useState('');
  const [runnerTarget, setRunnerTarget] = useState<string>('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [specJson, setSpecJson] = useState('');
  const [includeSpecChats, setIncludeSpecChats] = useState(true);
  const [shareCode, setShareCode] = useState('');
  const [sharePreview, setSharePreview] = useState<BotSharePreviewInfo | null>(null);
  const [includeShareChats, setIncludeShareChats] = useState(true);
  const [grokLink, setGrokLink] = useState('');
  const [grokPreview, setGrokPreview] = useState<GrokLinkPreviewInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const specPreview = useMemo(() => {
    const trimmed = specJson.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed) as {
        name?: string;
        avatar?: string;
        role?: string;
        description?: string;
        instructions?: string;
        skills?: unknown[];
        memories?: unknown[];
        vcoder_chats?: Array<{ messages?: unknown[] }>;
      };
      if (!parsed || typeof parsed !== 'object' || !parsed.name) return null;
      const chatMsgs = Array.isArray(parsed.vcoder_chats)
        ? parsed.vcoder_chats.reduce(
            (sum, s) => sum + (Array.isArray(s?.messages) ? s.messages.length : 0),
            0,
          )
        : 0;
      return {
        name: parsed.name,
        avatar: parsed.avatar || '🤖',
        role: parsed.role || 'general',
        summary: parsed.description || parsed.instructions || '',
        skillsCount: Array.isArray(parsed.skills) ? parsed.skills.length : 0,
        memoriesCount: Array.isArray(parsed.memories) ? parsed.memories.length : 0,
        chatMsgs,
      };
    } catch {
      return null;
    }
  }, [specJson]);

  useEffect(() => {
    if (open) {
      void onRefreshTemplates?.();
    }
  }, [open, onRefreshTemplates]);

  if (!open) return null;

  const handleQuickTemplate = async (tpl: BotTemplate) => {
    setErr(null);
    setBusy(true);
    try {
      await onCreate({
        template_id: tpl.template_id,
        runner_id: runnerTarget || undefined,
      });
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCustomCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('请填写同事名称');
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      await onCreate({
        name: name.trim(),
        avatar,
        instructions: instructions.trim(),
        runner_id: runnerTarget || undefined,
        is_primary: isPrimary,
      });
      setName('');
      setInstructions('');
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserPlus className="size-4 text-primary" />
            <h2 className="text-base font-semibold">添加 AI 同事（岗位市场与自定义）</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {err && (
            <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground">
              {err}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
              默认运行电脑（同一用户的多个同事共享云电脑 /workspace，代码任务通过 Worktree 隔离）
            </label>
            <select
              value={runnerTarget}
              onChange={(e) => setRunnerTarget(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
            >
              <option value="">
                ☁️ 我的持久云电脑（默认推荐 · 关机不断连）
              </option>
              {(machineInfo?.local_runners ?? []).map((r) => (
                <option key={r.runner_id} value={r.runner_id}>
                  💻 本地工作区：{r.workspace_root?.replace(/^\\\\\?\\/, '') || r.runner_id}
                </option>
              ))}
            </select>
          </div>

          {templates.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="size-3.5 text-primary" />
                官方精品岗位模板（一键启用）
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {templates.map((tpl) => (
                  <button
                    key={tpl.template_id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickTemplate(tpl)}
                    className="flex flex-col items-start rounded-xl border border-border bg-card p-3.5 text-left transition hover:border-primary/50 hover:bg-accent/40"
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
                    <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                      {tpl.tagline}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={(e) => void handleCustomCreate(e)} className="space-y-3 border-t border-border pt-4">
            <div className="text-xs font-semibold text-foreground">或自定义专职同事</div>

            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                {AVATAR_CHOICES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setAvatar(em)}
                    className={`flex size-8 items-center justify-center rounded-lg border text-base ${
                      avatar === em ? 'border-primary bg-accent' : 'border-border bg-background'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="同事名字（如：日志排障员、周报秘书）"
                className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
              />
            </div>

            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={4}
              placeholder="岗位职责与边界（例如：负责每日检查构建日志、整理改动摘要，禁止修改生产配置…）"
              className="w-full rounded-lg border border-input bg-background p-3 text-xs"
            />

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                />
                设为首席同事（置顶在花名册顶部）
              </label>

              <Button type="submit" size="sm" disabled={busy}>
                创建同事
              </Button>
            </div>
          </form>

          {controller && onImportGrokLink && (
            <div className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Link2 className="size-3.5 text-primary" />
                粘贴 Grok 岗位链接直接导入（支持 x.ai/bot/、grokbot://、市场链接）
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={grokLink}
                  onChange={(e) => {
                    setGrokLink(e.target.value);
                    setGrokPreview(null);
                  }}
                  placeholder="粘贴 https://x.ai/bot/... 或 grokbot://... 或市场岗位链接"
                  className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || !grokLink.trim()}
                  onClick={async () => {
                    setErr(null);
                    setBusy(true);
                    try {
                      const prev = await controller.callCloudRpc<GrokLinkPreviewInfo>(
                        'grok.preview',
                        { link: grokLink.trim() },
                      );
                      setGrokPreview(prev);
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  解析预览
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    busy ||
                    !grokLink.trim() ||
                    Boolean(grokPreview?.need_cursor_auth)
                  }
                  onClick={async () => {
                    setErr(null);
                    setBusy(true);
                    try {
                      const prev = await controller.callCloudRpc<GrokLinkPreviewInfo>(
                        'grok.preview',
                        { link: grokLink.trim() },
                      );
                      if (prev?.need_cursor_auth) {
                        setGrokPreview(prev);
                        return;
                      }
                      await onImportGrokLink(grokLink.trim(), runnerTarget || undefined);
                      setGrokLink('');
                      setGrokPreview(null);
                      onClose();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  一键导入
                </Button>
              </div>
              {grokPreview?.need_cursor_auth && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                  <span className="text-amber-700 dark:text-amber-300">
                    {grokPreview.message || '请先连接你的 Cursor 账号后再导入 Grok 岗位链接'}
                  </span>
                  {onOpenCursorConnect && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={onOpenCursorConnect}
                    >
                      去连接 Cursor 账号
                    </Button>
                  )}
                </div>
              )}
              {grokPreview && !grokPreview.need_cursor_auth && grokPreview.package && (
                <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    <span className="text-base">{grokPreview.package.avatar || '🤖'}</span>
                    <span>{grokPreview.package.name}</span>
                    {grokPreview.card?.creator && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">
                        作者 {grokPreview.card.creator}
                      </span>
                    )}
                    <span className="text-2xs text-muted-foreground">
                      技能 {grokPreview.package.skills?.length ?? 0} · 记忆{' '}
                      {grokPreview.package.memories?.length ?? 0}
                    </span>
                  </div>
                  <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">
                    {grokPreview.package.description || grokPreview.package.instructions}
                  </p>
                </div>
              )}
            </div>
          )}

          {onImportShareCode && (
            <div className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Share2 className="size-3.5 text-primary" />
                通过 8 位分享码导入同事（XXXX-XXXX）
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={shareCode}
                  onChange={(e) => {
                    setShareCode(e.target.value.toUpperCase());
                    setSharePreview(null);
                  }}
                  placeholder="输入同事分享码（如 K7WQ-9M2P）"
                  className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs uppercase"
                />
                {controller && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || !shareCode.trim()}
                    onClick={async () => {
                      setErr(null);
                      setBusy(true);
                      try {
                        const prev = await controller.callCloudRpc<BotSharePreviewInfo>(
                          'bot.share.preview',
                          { code: shareCode.trim() },
                        );
                        setSharePreview(prev);
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    预览岗位
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !shareCode.trim()}
                  onClick={async () => {
                    setErr(null);
                    setBusy(true);
                    try {
                      await onImportShareCode(
                        shareCode.trim(),
                        runnerTarget || undefined,
                        includeShareChats,
                      );
                      setShareCode('');
                      setSharePreview(null);
                      onClose();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  一键导入
                </Button>
              </div>
              {sharePreview && (
                <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    <span className="text-base">{sharePreview.package.avatar || '🤖'}</span>
                    <span>{sharePreview.package.name}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                      {sharePreview.package.role}
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      技能 {sharePreview.package.skills?.length ?? 0} · 记忆{' '}
                      {sharePreview.package.memories?.length ?? 0}
                    </span>
                  </div>
                  <p className="mt-1 mb-0 line-clamp-2 text-2xs text-muted-foreground">
                    {sharePreview.package.description || sharePreview.package.instructions}
                  </p>
                  {(sharePreview.chat_messages ?? 0) > 0 && (
                    <label className="flex items-center gap-1.5 pt-1 text-2xs text-foreground">
                      <input
                        type="checkbox"
                        checked={includeShareChats}
                        onChange={(e) => setIncludeShareChats(e.target.checked)}
                      />
                      <span>同时导入分享者附带的 {sharePreview.chat_messages} 条聊天记录</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {onImportSpec && (
            <div className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Upload className="size-3.5 text-primary" />
                  导入声明式岗位包（兼容 vcoderbot.grok/1 / BotSpec JSON）
                </div>
                <label className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-2xs text-muted-foreground hover:text-foreground">
                  选择 .json 文件
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void f.text().then((txt) => setSpecJson(txt));
                    }}
                  />
                </label>
              </div>
              <textarea
                value={specJson}
                onChange={(e) => setSpecJson(e.target.value)}
                rows={3}
                placeholder='粘贴导出的岗位包 JSON（{"format":"vcoderbot.grok/1","name":"..."}）；导入后的例行任务默认暂停，试跑验证后再开启。'
                className="w-full rounded-lg border border-input bg-background p-2.5 font-mono text-2xs"
              />
              {specPreview && (
                <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    <span className="text-base">{specPreview.avatar}</span>
                    <span>{specPreview.name}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                      {specPreview.role}
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      技能 {specPreview.skillsCount} · 记忆 {specPreview.memoriesCount}
                    </span>
                  </div>
                  {specPreview.summary && (
                    <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">
                      {specPreview.summary}
                    </p>
                  )}
                  {specPreview.chatMsgs > 0 && (
                    <label className="flex items-center gap-1.5 pt-0.5 text-2xs text-foreground">
                      <input
                        type="checkbox"
                        checked={includeSpecChats}
                        onChange={(e) => setIncludeSpecChats(e.target.checked)}
                      />
                      <span>同时导入包内附带的 {specPreview.chatMsgs} 条聊天记录</span>
                    </label>
                  )}
                </div>
              )}
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || !specJson.trim()}
                  onClick={async () => {
                    setErr(null);
                    setBusy(true);
                    try {
                      await onImportSpec(
                        specJson.trim(),
                        includeSpecChats,
                        runnerTarget || undefined,
                      );
                      setSpecJson('');
                      onClose();
                    } catch (ie) {
                      setErr(ie instanceof Error ? ie.message : String(ie));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Upload className="mr-1 size-3.5" />
                  导入并创建同事
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
