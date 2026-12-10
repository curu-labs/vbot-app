import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Cpu, ExternalLink, KeyRound, Link2, RefreshCw, Shield, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  AdminOverviewInfo,
  BotSummary,
  CursorStatusInfo,
  UserLLMConfigInfo,
} from '../botClient.ts';
import { AdminConsoleSection } from './AdminConsoleSection.tsx';
import { UserUsageSummarySection } from './UserUsageSummarySection.tsx';

export type PlatformSettingsTab = 'byok' | 'account' | 'usage' | 'admin';

interface PlatformSettingsModalProps {
  open: boolean;
  initialTab?: PlatformSettingsTab;
  controller: CloudBotBridgeController;
  bots?: BotSummary[];
  onClose: () => void;
  onTemplatesChanged?: () => void;
}

export function PlatformSettingsModal({
  open,
  initialTab = 'byok',
  controller,
  bots = [],
  onClose,
  onTemplatesChanged,
}: PlatformSettingsModalProps) {
  const [tab, setTab] = useState<PlatformSettingsTab>(initialTab);
  const [providerKind, setProviderKind] = useState<'anthropic' | 'openai'>('anthropic');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyMask, setKeyMask] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [probedModels, setProbedModels] = useState<string[]>([]);
  // Without the user's own gateway the default must be a platform model.
  const modelChoices = enabled ? probedModels : controller.getPlatformModels();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [adminData, setAdminData] = useState<AdminOverviewInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Account (Local Password & Cursor Sign-In) state
  const [whoamiUser, setWhoamiUser] = useState<{
    org_id: string;
    user_id: string;
    has_local_password: boolean;
  } | null>(null);
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [cursorStatus, setCursorStatus] = useState<CursorStatusInfo>({
    signed_in: false,
    waiting: false,
  });

  const refreshCursorStatus = useCallback(async () => {
    try {
      const st = await controller.callCloudRpc<CursorStatusInfo>('cursor.status', {});
      if (st) {
        setCursorStatus(st);
      }
    } catch {
      // ignore offline cursor status errors
    }
  }, [controller]);

  const loadAll = useCallback(async () => {
    setErr(null);
    try {
      const who = await controller.callCloudRpc<{
        org_id?: string;
        user_id?: string;
        has_local_password?: boolean;
      }>('auth.whoami', {});
      if (who?.user_id) {
        setWhoamiUser({
          org_id: who.org_id || 'local',
          user_id: who.user_id,
          has_local_password: Boolean(who.has_local_password),
        });
      }
    } catch {
      // ignore whoami error
    }
    void refreshCursorStatus();
    try {
      const cfg = await controller.callCloudRpc<UserLLMConfigInfo>('user.llm.get', {});
      if (cfg) {
        const nextKind = cfg.provider_kind === 'openai' ? 'openai' : 'anthropic';
        const nextBaseUrl = cfg.base_url || '';
        const nextDefaultModel = cfg.default_model || '';
        const nextEnabled = Boolean(cfg.enabled);
        setProviderKind(nextKind);
        setBaseUrl(nextBaseUrl);
        setKeyMask(cfg.key_mask || '');
        setDefaultModel(nextDefaultModel);
        setEnabled(nextEnabled);
        void controller.syncUserLLMConfig({
          defaultModel: nextDefaultModel,
          enabled: nextEnabled,
        });
        if (cfg.has_api_key || cfg.key_mask) {
          try {
            const probed = await controller.callCloudRpc<{ models: string[] }>(
              'user.llm.probe_models',
              {
                provider_kind: nextKind,
                base_url: nextBaseUrl,
              },
            );
            const list = Array.isArray(probed?.models) ? probed.models : [];
            setProbedModels(list);
            if (list.length > 0) {
              void controller.syncUserLLMConfig({ models: list });
            }
          } catch {
            // ignore silent auto-probe failure on modal open
          }
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }

    try {
      const ov = await controller.callCloudRpc<AdminOverviewInfo>('admin.overview', {});
      if (ov && Array.isArray(ov.users)) {
        setAdminData(ov);
        setIsAdmin(true);
      }
    } catch {
      setIsAdmin(false);
    }
  }, [controller]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setMsg(null);
      setErr(null);
      void loadAll();
    }
  }, [open, initialTab, loadAll]);

  useEffect(() => {
    if (!open || !cursorStatus.waiting) return undefined;
    const timer = window.setInterval(() => {
      void refreshCursorStatus();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [open, cursorStatus.waiting, refreshCursorStatus]);

  if (!open) return null;

  const handleChangeLocalPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPass) {
      setErr('请输入当前原密码');
      return;
    }
    if (newPass.length < 6) {
      setErr('新密码长度至少 6 位');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await controller.callCloudRpc('auth.password.change', {
        old: oldPass,
        new: newPass,
      });
      setOldPass('');
      setNewPass('');
      setMsg('本地登录密码已修改成功');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  const handleCursorSignIn = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await controller.callCloudRpc<{ url: string }>('cursor.signin', {});
      if (res?.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      }
      await refreshCursorStatus();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  const handleCursorSignOut = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await controller.callCloudRpc('cursor.signout', {});
      setCursorStatus({ signed_in: false, waiting: false });
      setMsg('已断开你的 Cursor 账号连接');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  const handleProbeModels = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await controller.callCloudRpc<{ models: string[] }>('user.llm.probe_models', {
        provider_kind: providerKind,
        base_url: baseUrl.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
      });
      const list = Array.isArray(res?.models) ? res.models : [];
      setProbedModels(list);
      if (list.length > 0) {
        void controller.syncUserLLMConfig({ models: list });
        if (!defaultModel.trim()) {
          setDefaultModel(list[0]);
        }
      }
      setMsg(`连通成功，探测到 ${list.length} 个可用模型`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveByok = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const saved = await controller.callCloudRpc<UserLLMConfigInfo>('user.llm.save', {
        provider_kind: providerKind,
        base_url: baseUrl.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
        default_model: defaultModel.trim(),
        enabled,
      });
      setKeyMask(saved.key_mask || '');
      setApiKey('');
      setDefaultModel(saved.default_model || '');
      setEnabled(saved.enabled);
      void controller.syncUserLLMConfig({
        defaultModel: saved.default_model || '',
        enabled: Boolean(saved.enabled),
        ...(probedModels.length > 0 ? { models: probedModels } : {}),
      });
      setMsg(saved.enabled ? '已保存并启用个人自定义模型（BYOK）' : '已保存自定义模型配置（当前未启用）');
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
        className={cn(
          'flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-pop transition-[max-width]',
          (tab === 'admin' && isAdmin) || tab === 'usage' ? 'max-w-4xl' : 'max-w-2xl',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('byok')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                tab === 'byok'
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Cpu className="size-3.5" />
              自定义模型 (BYOK)
            </button>
            <button
              type="button"
              onClick={() => setTab('account')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                tab === 'account'
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <KeyRound className="size-3.5" />
              账号与连接
            </button>
            <button
              type="button"
              onClick={() => setTab('usage')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                tab === 'usage'
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <BarChart3 className="size-3.5" />
              用量汇总
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setTab('admin')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                  tab === 'admin'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Shield className="size-3.5" />
                平台管理 (Admin)
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {err && (
            <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-destructive-subtle-foreground">
              {err}
            </div>
          )}
          {msg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-600 dark:text-emerald-400">
              {msg}
            </div>
          )}

          {tab === 'usage' && <UserUsageSummarySection controller={controller} bots={bots} />}

          {tab === 'account' && (
            <div className="space-y-4">
              {/* Cursor Account Card for Grok Bot Link Import */}
              <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Link2 className="size-4 text-primary" />
                    <span>Cursor 账号连接（用于粘贴 Grok 岗位链接直接导入）</span>
                  </div>
                  {cursorStatus.signed_in ? (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-2xs font-medium text-emerald-600 dark:text-emerald-400">
                      已连接
                    </span>
                  ) : cursorStatus.waiting ? (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-2xs font-medium text-amber-600 dark:text-amber-400">
                      等待浏览器授权…
                    </span>
                  ) : (
                    <span className="rounded bg-muted px-2 py-0.5 text-2xs text-muted-foreground">
                      未连接
                    </span>
                  )}
                </div>
                <p className="m-0 text-muted-foreground">
                  连接你自己的 Cursor 账号后，可在「添加 AI 同事」里直接粘贴{' '}
                  <code>x.ai/bot/...</code>、<code>grokbot://</code> 或市场岗位地址导入岗位（凭证经 AES-256-GCM 加密存储且仅对当前账号可见）。
                </p>
                {cursorStatus.error && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-2.5 py-1.5 text-2xs text-destructive-subtle-foreground">
                    {cursorStatus.error}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {cursorStatus.signed_in ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleCursorSignOut()}
                    >
                      断开 Cursor 连接
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleCursorSignIn()}
                      >
                        <ExternalLink className="mr-1 size-3.5" />
                        {cursorStatus.waiting ? '重新打开 Cursor 授权页' : '使用浏览器登录 Cursor'}
                      </Button>
                      {cursorStatus.waiting && cursorStatus.login_url && (
                        <a
                          href={cursorStatus.login_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-2xs text-primary underline"
                        >
                          如果浏览器未自动弹出，点击这里完成授权
                        </a>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Local Password Change Card */}
              <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <KeyRound className="size-4 text-primary" />
                    <span>修改本地登录密码</span>
                  </div>
                  {whoamiUser && (
                    <span className="font-mono text-2xs text-muted-foreground">
                      {whoamiUser.user_id} ({whoamiUser.org_id})
                    </span>
                  )}
                </div>
                {whoamiUser && !whoamiUser.has_local_password ? (
                  <p className="m-0 text-muted-foreground">
                    当前账号通过企业 SSO / 令牌登录，未设置本地密码（如需开通本地账号密码登录，可由管理员在后台设置密码）。
                  </p>
                ) : (
                  <form onSubmit={(e) => void handleChangeLocalPassword(e)} className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-2xs text-muted-foreground">当前原密码</label>
                        <input
                          type="password"
                          value={oldPass}
                          onChange={(e) => setOldPass(e.target.value)}
                          placeholder="输入当前密码校验身份"
                          autoComplete="current-password"
                          className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-2xs text-muted-foreground">
                          新密码（至少 6 位）
                        </label>
                        <input
                          type="password"
                          value={newPass}
                          onChange={(e) => setNewPass(e.target.value)}
                          placeholder="输入不少于 6 位的新密码"
                          autoComplete="new-password"
                          className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" disabled={busy || !oldPass || newPass.length < 6}>
                        更新密码
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'byok' && (
            <form onSubmit={(e) => void handleSaveByok(e)} className="space-y-3.5">
              <p className="m-0 text-muted-foreground">
                配置你的个人 Anthropic 或 OpenAI 兼容网关与密钥（AES-256-GCM 加密存储，开启后自动接管你名下所有 AI 同事的模型调用）。
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-medium text-muted-foreground">协议类型</label>
                  <select
                    value={providerKind}
                    onChange={(e) => setProviderKind(e.target.value as 'anthropic' | 'openai')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                  >
                    <option value="anthropic">Anthropic Messages (/v1/messages)</option>
                    <option value="openai">OpenAI Compatible (/v1/chat/completions)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted-foreground">Base URL（留空用官方默认）</label>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder={
                      providerKind === 'openai'
                        ? 'https://api.openai.com'
                        : 'https://api.anthropic.com'
                    }
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-muted-foreground">
                  API Key {keyMask ? `（已加密保存：${keyMask}，留空保持不变）` : ''}
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="sk-..."
                    className="flex-1 rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleProbeModels()}
                  >
                    <RefreshCw className="mr-1 size-3.5" />
                    探测模型列表
                  </Button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-muted-foreground">默认模型 ID</label>
                <input
                  type="text"
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  placeholder={
                    enabled
                      ? '你的网关提供的模型 ID'
                      : `留空使用平台默认（${controller.getPlatformDefaultModel()}）`
                  }
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                />
                {!enabled && (
                  <p className="mt-1 text-2xs text-muted-foreground">
                    未启用自定义模型时，只能选平台网关提供的模型。
                  </p>
                )}
                {modelChoices.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {modelChoices.slice(0, 12).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDefaultModel(m)}
                        className={cn(
                          'rounded border px-2 py-0.5 font-mono text-2xs',
                          defaultModel === m
                            ? 'border-primary bg-primary/15 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                  />
                  启用自定义模型（覆盖平台默认网关）
                </label>
                <Button type="submit" size="sm" disabled={busy}>
                  保存配置
                </Button>
              </div>
            </form>
          )}

          {tab === 'admin' && isAdmin && adminData && (
            <AdminConsoleSection
              controller={controller}
              adminData={adminData}
              busy={busy}
              setBusy={setBusy}
              setMsg={setMsg}
              setErr={setErr}
              onReload={loadAll}
              onTemplatesChanged={onTemplatesChanged}
            />
          )}
        </div>
      </div>
    </div>
  );
}
