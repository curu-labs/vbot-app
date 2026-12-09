import { useCallback, useEffect, useState } from 'react';
import { Cpu, RefreshCw, Shield, X } from 'lucide-react';
import { Button } from '@vcoder/ui/components/button';
import { cn } from '@vcoder/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { AdminOverviewInfo, UserLLMConfigInfo } from '../botClient.ts';
import { AdminConsoleSection } from './AdminConsoleSection.tsx';

interface PlatformSettingsModalProps {
  open: boolean;
  initialTab?: 'byok' | 'admin';
  controller: CloudBotBridgeController;
  onClose: () => void;
  onTemplatesChanged?: () => void;
}

export function PlatformSettingsModal({
  open,
  initialTab = 'byok',
  controller,
  onClose,
  onTemplatesChanged,
}: PlatformSettingsModalProps) {
  const [tab, setTab] = useState<'byok' | 'admin'>(initialTab);
  const [providerKind, setProviderKind] = useState<'anthropic' | 'openai'>('anthropic');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyMask, setKeyMask] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [probedModels, setProbedModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [adminData, setAdminData] = useState<AdminOverviewInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const loadAll = useCallback(async () => {
    setErr(null);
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

  if (!open) return null;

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
          tab === 'admin' && isAdmin ? 'max-w-4xl' : 'max-w-2xl',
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
                  placeholder="如 claude-sonnet-4-6 或 gpt-4.1"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                />
                {probedModels.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {probedModels.slice(0, 12).map((m) => (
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
