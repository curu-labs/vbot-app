import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceSettings } from './AccessSettings.tsx';
import { AboutSettings } from './AboutSettings.tsx';
import { AppearanceSettings } from './AppearanceSettings.tsx';
import { Laptop, BarChart3, Cpu, KeyRound, Palette, RefreshCw, Shield, Users } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Field, FieldDescription, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';
import { accountApi, adminApi, llmApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import { AdminConsoleSection } from './AdminConsoleSection.tsx';
import { FeishuPushPolicyControls } from './FeishuConciergeSection.tsx';
import { ModelPicker } from './ModelPicker.tsx';
import type { useDesktopUpdate } from '../useDesktopUpdate.ts';
import { UserUsageSummarySection } from './UserUsageSummarySection.tsx';
import { TeamPanelSection } from './TeamModal.tsx';

type Schemas = components['schemas'];
type DesktopUpdateApi = ReturnType<typeof useDesktopUpdate>;

export type PlatformSettingsTab = 'appearance' | 'byok' | 'devices' | 'account' | 'usage' | 'admin' | 'about' | 'team';

const TAB_TITLE: Record<PlatformSettingsTab, [string, string]> = {
  appearance: ['外观与语言', 'Appearance & language'],
  byok: ['模型设置', 'Model settings'],
  account: ['账号与连接', 'Account & connections'],
  devices: ['我的电脑', 'My computer'],
  usage: ['用量', 'Usage'],
  admin: ['管理后台', 'Admin console'],
  about: ['关于与更新', 'About & updates'],
  team: ['团队', 'Team'],
};
const TAB_ICON = { appearance: Palette, devices: Laptop, byok: Cpu, account: KeyRound, usage: BarChart3, admin: Shield, about: RefreshCw, team: Users };
const NAV_TABS: PlatformSettingsTab[] = ['usage', 'team', 'byok', 'devices', 'account', 'appearance', 'about'];

type Notice = string | [string, string];

// These RPCs currently send human-readable messages without a locale or a stable
// error identifier. Preserve the RPC code and leave unknown provider errors intact.
const accountErrors = new Map([
  ['原密码不正确', 'The current password is incorrect.'],
  ['密码长度至少 6 位', 'Use at least 6 characters for your password.'],
  ['该账号为 SSO 账号或未设置本地密码，无法修改本地密码', 'This account has no local password. Contact your administrator.'],
  ['请先填写或保存 API Key 后再探测模型列表', 'Enter or save an API key before fetching models.'],
]);

function noticeText(value: Notice, zh: boolean) {
  if (Array.isArray(value)) return value[zh ? 0 : 1];
  if (zh) return value;
  const prefix = value.match(/^\[-?\d+\]\s*/)?.[0] ?? '';
  const message = value.slice(prefix.length);
  return prefix + (accountErrors.get(message) ?? message
    .replace(/^模型列表探测失败 \(HTTP (\d+)\)/, 'Could not fetch models (HTTP $1)'));
}

interface PlatformSettingsModalProps {
  open: boolean;
  initialTab?: PlatformSettingsTab;
  controller: CloudBotBridgeController;
  bots?: BotSummary[];
  connected?: boolean;
  appsRev?: number;
  userName?: string;
  onOpenApps?: () => void;
  onOpenAdminPanel?: () => void;
  onClose: () => void;
  onTemplatesChanged?: () => void;
  update?: DesktopUpdateApi;
}

export function PlatformSettingsModal({
  open,
  initialTab = 'usage',
  controller,
  bots = [],
  connected = false,
  appsRev = 0,
  userName = '',
  onOpenApps,
  onOpenAdminPanel,
  onClose,
  onTemplatesChanged,
  update,
}: PlatformSettingsModalProps) {
  const zh = useI18n().language.startsWith('zh');
  const [tab, setTab] = useState<PlatformSettingsTab>(initialTab);
  const displayName = userName.trim() || (zh ? '我' : 'Me');
  const [providerKind, setProviderKind] = useState<'anthropic' | 'openai'>('anthropic');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyMask, setKeyMask] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [contextWindow, setContextWindow] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [probedModels, setProbedModels] = useState<string[]>([]);
  // Without the user's own gateway the default must be a platform model.
  const modelChoices = enabled ? probedModels : controller.getPlatformModels();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Notice | null>(null);
  const [err, setErr] = useState<Notice | null>(null);

  const [adminData, setAdminData] = useState<Schemas['AdminOverviewResponse'] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Account (Local Password) state
  const [whoamiUser, setWhoamiUser] = useState<{
    user_id: string;
    username?: string;
    has_local_password: boolean;
  } | null>(null);
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');

  const loadAll = useCallback(async () => {
    setErr(null);
    try {
      // 快照里的登录态不含 has_local_password，这里仍需单独查询当前用户。
      const who = await accountApi.getAuthMe(controller.api);
      if (who.user_id) {
        setWhoamiUser({
          user_id: who.user_id,
          username: who.username,
          has_local_password: who.has_local_password,
        });
      }
    } catch {
      // ignore whoami error
    }
    try {
      const cfg = await llmApi.getUserLLM(controller.api);
      const nextKind = cfg.provider_kind;
      const nextBaseUrl = cfg.base_url || '';
      const nextDefaultModel = cfg.default_model || '';
      const nextEnabled = cfg.enabled;
      setProbedModels([]);
      setProviderKind(nextKind);
      setBaseUrl(nextBaseUrl);
      setKeyMask(cfg.key_mask || '');
      setDefaultModel(nextDefaultModel);
      setContextWindow(cfg.context_window ? String(cfg.context_window) : '');
      setEnabled(nextEnabled);
      void controller.syncUserLLMConfig({
        defaultModel: nextDefaultModel,
        contextWindow: cfg.context_window,
        enabled: nextEnabled,
        llmReady: cfg.llm_ready,
      });
      if (cfg.has_api_key || cfg.key_mask) {
        try {
          const probed = await llmApi.probeUserLLMModels(controller.api, {
            providerKind: nextKind,
            baseUrl: nextBaseUrl,
          });
          const list = probed.models;
          setProbedModels(list);
          void controller.syncUserLLMConfig({ models: list });
        } catch {
          // ignore silent auto-probe failure on modal open
        }
      }
    } catch (e) {
      setErr(errorMessageForUi(e));
    }

    try {
      // 非管理员会被拒绝（403），按非管理员处理。
      setAdminData(await adminApi.getAdminOverview(controller.api));
      setIsAdmin(true);
    } catch {
      setIsAdmin(false);
    }
  }, [controller]);

  // 外观是纯本地设置，离线也要能打开；其他页签第一次打开时再拉数据。
  const loaded = useRef(false);
  useEffect(() => {
    if (!open) {
      loaded.current = false;
      return;
    }
    setTab(initialTab);
    setMsg(null);
    setErr(null);
  }, [open, initialTab]);
  useEffect(() => {
    if (!open || tab === 'appearance' || loaded.current) return;
    loaded.current = true;
    void loadAll();
  }, [open, tab, loadAll]);

  if (!open) return null;

  const selectTab = (id: PlatformSettingsTab) => {
    setTab(id);
    setMsg(null);
    setErr(null);
  };

  const handleChangeLocalPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!oldPass) {
      setErr(['请输入当前密码。', 'Enter your current password.']);
      return;
    }
    if (newPass.length < 6) {
      setErr(['新密码至少需要 6 位。', 'Use at least 6 characters for your new password.']);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await accountApi.changePassword(controller.api, oldPass, newPass);
      setOldPass('');
      setNewPass('');
      setMsg(['本地登录密码已更新。', 'Local password updated.']);
    } catch (e2) {
      setErr(errorMessageForUi(e2));
    } finally {
      setBusy(false);
    }
  };

  const handleProbeModels = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await llmApi.probeUserLLMModels(controller.api, {
        providerKind,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
      });
      const list = res.models;
      // This probe may use unsaved credentials. Publish its models only after save.
      setProbedModels(list);
      if (list.length > 0 && !defaultModel.trim()) setDefaultModel(list[0]);
      setMsg([
        `连接成功，获取到 ${list.length} 个模型。`,
        `Connected. Found ${list.length} ${list.length === 1 ? 'model' : 'models'}.`,
      ]);
    } catch (e) {
      setErr(errorMessageForUi(e));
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
      if (enabled && !defaultModel.trim()) {
        setErr(['请选择或输入个人网关的模型。', 'Choose or enter a model for your gateway.']);
        return;
      }
      const saved = await llmApi.saveUserLLM(controller.api, {
        provider_kind: providerKind,
        base_url: baseUrl.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
        default_model: enabled ? defaultModel.trim() : '',
        ...(enabled ? { context_window: Number(contextWindow) } : {}),
        enabled,
      });
      setKeyMask(saved.key_mask || '');
      setApiKey('');
      setDefaultModel(saved.default_model || '');
      setEnabled(saved.enabled);
      void controller.syncUserLLMConfig({
        defaultModel: saved.default_model || '',
        contextWindow: saved.context_window,
        enabled: saved.enabled,
        llmReady: saved.llm_ready,
        models: probedModels,
      });
      onClose();
    } catch (e2) {
      setErr(errorMessageForUi(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex h-[min(90dvh,54rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-[min(76rem,calc(100%-2rem))] md:flex-row">
        <aside className="flex shrink-0 flex-col gap-2 border-b border-border bg-muted/40 p-3 md:w-60 md:border-r md:border-b-0">
          <div className="flex items-center gap-2.5 px-1.5 pt-1 pr-8 pb-2">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--vc-user-avatar)] text-lg font-medium text-[var(--vc-user-avatar-foreground)]">
              {Array.from(displayName)[0]?.toUpperCase() || '?'}
            </span>
            <div className="min-w-0">
              <DialogTitle className="m-0 truncate text-lg leading-5 font-semibold" title={displayName}>{displayName}</DialogTitle>
              <DialogDescription className="m-0 text-sm leading-5 text-muted-foreground">
                {isAdmin ? (zh ? '管理员' : 'Admin') : (zh ? '成员' : 'Member')}
              </DialogDescription>
            </div>
          </div>
          <nav aria-label={zh ? '个人中心' : 'Personal center'} className="flex gap-1 overflow-x-auto md:min-h-0 md:flex-1 md:flex-col md:overflow-y-auto">
            {NAV_TABS.map((id) => {
              const Icon = TAB_ICON[id];
              const active = id === tab;
              return (
                <button key={id} type="button" aria-current={active ? 'page' : undefined} onClick={() => selectTab(id)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-base whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:stroke-[1.65]',
                    active ? 'bg-accent font-semibold text-foreground [&>svg]:text-link' : 'text-muted-foreground hover:bg-foreground/6 hover:text-foreground',
                  )}>
                  <Icon />{TAB_TITLE[id][zh ? 0 : 1]}
                </button>
              );
            })}
          </nav>
          {isAdmin && onOpenAdminPanel && (
            <div className="shrink-0 border-t border-border pt-2">
              <button type="button" onClick={() => { onClose(); onOpenAdminPanel(); }}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-base text-muted-foreground outline-none transition-colors hover:bg-foreground/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:stroke-[1.65]">
                <Shield />{TAB_TITLE.admin[zh ? 0 : 1]}
              </button>
            </div>
          )}
        </aside>

        <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 sm:p-7">
          <header className="pr-8">
            <h2 className="m-0 text-[length:calc(17px*var(--vc-font-scale,1))] leading-6 font-semibold">{TAB_TITLE[tab][zh ? 0 : 1]}</h2>
          </header>

          <div className="mt-4 space-y-4 text-xs">
          {err && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-destructive-subtle-foreground">
              {noticeText(err, zh)}
            </div>
          )}
          {msg && (
            <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-600 dark:text-emerald-400">
              {noticeText(msg, zh)}
            </div>
          )}

          {tab === 'appearance' && <AppearanceSettings />}

          {tab === 'about' && update && <AboutSettings update={update} />}

          {tab === 'usage' &&<UserUsageSummarySection controller={controller} bots={bots} />}

          {tab === 'devices' && <DeviceSettings controller={controller} />}

          {tab === 'account' && (
            <div className="space-y-4">
              {/* Local Password Change Card */}
              <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <KeyRound className="size-4 text-primary" />
                    <span>{zh ? '修改本地登录密码' : 'Change local password'}</span>
                  </div>
                  {whoamiUser && (
                    <span className="font-mono text-2xs text-muted-foreground" title={whoamiUser.user_id}>
                      {whoamiUser.username || whoamiUser.user_id}
                    </span>
                  )}
                </div>
                {whoamiUser && !whoamiUser.has_local_password ? (
                  <p className="m-0 text-muted-foreground">
                    {zh ? '当前账号使用企业单点登录或令牌登录。如需使用本地密码，请联系管理员设置。'
                      : 'You sign in with single sign-on or a token. Contact your administrator to set up a local password.'}
                  </p>
                ) : (
                  <form onSubmit={(e) => void handleChangeLocalPassword(e)} className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="account-current-password" className="mb-1 block text-2xs text-muted-foreground">
                          {zh ? '当前密码' : 'Current password'}
                        </label>
                        <input
                          id="account-current-password"
                          type="password"
                          value={oldPass}
                          onChange={(e) => setOldPass(e.target.value)}
                          placeholder={zh ? '输入当前密码' : 'Enter your current password'}
                          autoComplete="current-password"
                          className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="account-new-password" className="mb-1 block text-2xs text-muted-foreground">
                          {zh ? '新密码（至少 6 位）' : 'New password (at least 6 characters)'}
                        </label>
                        <input
                          id="account-new-password"
                          type="password"
                          value={newPass}
                          onChange={(e) => setNewPass(e.target.value)}
                          placeholder={zh ? '输入新密码' : 'Enter a new password'}
                          autoComplete="new-password"
                          className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" disabled={busy || !oldPass || newPass.length < 6}>
                        {zh ? '更新密码' : 'Update password'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
              <FeishuPushPolicyControls
                standalone
                controller={controller}
                onStatus={(m) => setMsg(m)}
                onError={(e) => setErr(e)}
              />
              <p className="text-muted-foreground">
                {zh ? '在「应用连接」中管理其他应用账号，在同事详情的「同事授权」中设置访问权限。'
                  : 'Manage other accounts in App connections. To grant access, open App permissions in a teammate’s profile.'}
              </p>
            </div>
          )}

          {tab === 'byok' && (
            <form onSubmit={(e) => void handleSaveByok(e)} className="space-y-5">
              <div role="radiogroup" aria-label={zh ? '模型来源' : 'Model source'} className="grid grid-cols-2 gap-2">
                {[
                  { on: false, title: zh ? '平台模型' : 'Platform models',
                    desc: zh ? '使用管理员配置的平台网关' : 'Use the gateway set up by your administrator.' },
                  { on: true, title: zh ? '个人网关' : 'Personal gateway',
                    desc: zh ? '所有 AI 同事共用你的 API Key' : 'Use your API key for all AI teammates.' },
                ].map(({ on, title, desc }) => (
                  <button
                    key={title}
                    type="button"
                    role="radio"
                    aria-checked={enabled === on}
                    onClick={() => setEnabled(on)}
                    className={cn(
                      'rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      enabled === on
                        ? 'border-primary bg-primary/8'
                        : 'border-border bg-card hover:bg-muted/60',
                    )}
                  >
                    <span className="block text-sm font-medium text-foreground">{title}</span>
                    <span className="mt-0.5 block text-muted-foreground">{desc}</span>
                  </button>
                ))}
              </div>

              {enabled && (
                <fieldset className="m-0 space-y-3 rounded-xl border border-border p-4">
                  <legend className="px-1.5 text-xs font-medium text-foreground">{zh ? '网关连接' : 'Gateway connection'}</legend>
                  <div role="radiogroup" aria-label={zh ? '协议类型' : 'API protocol'} className="flex gap-1 rounded-lg bg-muted p-0.5">
                    {(
                      [
                        ['anthropic', 'Anthropic', '/v1/messages'],
                        ['openai', zh ? 'OpenAI 兼容' : 'OpenAI compatible', '/v1/chat/completions'],
                      ] as const
                    ).map(([kind, name, path]) => (
                      <button
                        key={kind}
                        type="button"
                        role="radio"
                        aria-checked={providerKind === kind}
                        onClick={() => {
                          if (providerKind !== kind) setProbedModels([]);
                          setProviderKind(kind);
                        }}
                        title={path}
                        className={cn(
                          'flex-1 rounded-md px-3 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                          providerKind === kind
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {name}
                      </button>
                    ))}
                  </div>

                  <Field>
                    <FieldLabel htmlFor="byok-base-url" className="text-xs">
                      Base URL
                    </FieldLabel>
                    <Input
                      id="byok-base-url"
                      value={baseUrl}
                      onChange={(e) => {
                        setProbedModels([]);
                        setBaseUrl(e.target.value);
                      }}
                      placeholder={
                        providerKind === 'openai' ? 'https://api.openai.com' : 'https://api.anthropic.com'
                      }
                      className="font-mono text-xs"
                    />
                    <FieldDescription className="text-2xs">
                      {zh ? '留空使用官方地址。' : 'Leave blank to use the provider’s default URL.'}
                    </FieldDescription>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="byok-api-key" className="text-xs">
                      API Key
                    </FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="byok-api-key"
                        type="password"
                        value={apiKey}
                        onChange={(e) => {
                          setProbedModels([]);
                          setApiKey(e.target.value);
                        }}
                        placeholder={keyMask ? (zh ? `已保存 ${keyMask}` : `Saved ${keyMask}`) : 'sk-...'}
                        autoComplete="off"
                        className="font-mono text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void handleProbeModels()}
                        className="shrink-0"
                      >
                        <RefreshCw className={cn('mr-1 size-3.5', busy && 'animate-spin')} />
                        {zh ? '获取模型' : 'Fetch models'}
                      </Button>
                    </div>
                    <FieldDescription className="text-2xs">
                      {keyMask && (zh ? '留空则继续使用已保存的密钥。' : 'Leave blank to keep your saved key. ')}
                      {zh ? '密钥加密存储，仅你的账号可用。' : 'Your key is encrypted and available only to your account.'}
                    </FieldDescription>
                  </Field>
                </fieldset>
              )}

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-medium text-foreground">{zh ? '默认模型' : 'Default model'}</span>
                  <span className="text-2xs text-muted-foreground">
                    {enabled && modelChoices.length > 0 && (zh ? `${modelChoices.length} 个可选` : `${modelChoices.length} available`)}
                  </span>
                </div>
                {!enabled ? (
                  <p className="m-0 text-xs text-muted-foreground">
                    {zh ? '平台按工作用途自动选择模型。' : 'The platform selects a model for each task.'}
                  </p>
                ) : modelChoices.length > 0 ? (
                  <ModelPicker
                    models={modelChoices}
                    value={defaultModel}
                    onChange={setDefaultModel}
                    emptyLabel={zh ? '请选择个人网关模型' : 'Select a model from your gateway'}
                  />
                ) : (
                  <>
                    <Input
                      aria-label={zh ? '默认模型' : 'Default model'}
                      value={defaultModel}
                      onChange={(e) => setDefaultModel(e.target.value)}
                      placeholder={zh ? '输入网关提供的模型 ID' : 'Enter the model ID from your gateway'}
                      className="font-mono text-xs"
                    />
                    <p className="m-0 text-2xs text-muted-foreground">
                      {zh ? '填写密钥后，点击「获取模型」从列表中选择。' : 'Enter your API key and choose “Fetch models” to select from a list.'}
                    </p>
                  </>
                )}
                {enabled && (
                  <label className="block space-y-1 pt-2">
                    <span className="text-xs font-medium">{zh ? '上下文上限（Token）' : 'Context window (tokens)'}</span>
                    <Input type="number" min={1} max={2147483647} step={1}
                      value={contextWindow} onChange={(event) => setContextWindow(event.target.value)}
                      placeholder={zh ? '留空使用默认窗口' : 'Leave blank to use the default'} />
                    <span className="text-2xs text-muted-foreground">
                      {zh ? '对话、笔记整理与记忆整理共用此模型和窗口。' : 'Chats, notes and memory use the same model and context window.'}
                    </span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
                <span className="text-muted-foreground">
                  {enabled
                    ? (zh ? '保存后，所有 AI 同事将使用你的个人网关。' : 'All AI teammates will use your personal gateway once you save.')
                    : (zh ? '保存后，所有 AI 同事将使用平台网关。' : 'All AI teammates will use the platform gateway once you save.')}
                </span>
                <Button type="submit" size="sm" disabled={busy}>
                  {zh ? '保存设置' : 'Save settings'}
                </Button>
              </div>
            </form>
          )}

          {tab === 'team' && (
            <TeamPanelSection
              controller={controller}
              bots={bots}
              connected={connected}
              onOpenApps={onOpenApps ?? (() => {})}
              appsRev={appsRev}
            />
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
        </section>
      </DialogContent>
    </Dialog>
  );
}
