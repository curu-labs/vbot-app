import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import I18n from '@vbot/ui/i18n/index.ts';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { ApiClient } from '../api/client.ts';
import { adminApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { HubSettingsInfo, HubSyncStatusInfo } from '../botClient.ts';
import { ConfirmAction } from './ConfirmAction.tsx';

const TOKEN_WARN_MS = 30 * 24 * 3600 * 1000;
// 与服务端一致（hub_settings.go 的 hubRepoRE）：必须是 组织/仓库，重名仓库靠组织区分。
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function isValidHubRepo(repo: string): boolean {
  return REPO_RE.test(repo);
}

function formatTime(ms?: number): string {
  return ms && ms > 0 ? new Date(ms).toLocaleString() : '—';
}

/** 线上内容来自哪个仓库的哪次提交，例如 `curu-labs/vbot-hub@main · 3e01202`。 */
export function hubVersionLabel(st: HubSyncStatusInfo | undefined): string {
  if (!st?.synced_repo) return I18n.t('AdminHub.NotSynced');
  return `${st.synced_repo}@${st.synced_ref || 'main'} · ${(st.synced_commit || '').slice(0, 7) || '—'}`;
}

/**
 * 自动拉取是否因"新仓库/分支还没手动同步过"而暂停，条件与服务端定时器一致
 * （docs/design/hub-remote-sync.md §6.4）。间隔为 0 时本来就不自动拉，不算暂停。
 */
export function hubAutoPullPaused(saved: HubSettingsInfo | null, status: HubSyncStatusInfo | undefined): boolean {
  if (!saved?.repo || saved.poll_interval_sec <= 0) return false;
  return status?.synced_repo !== saved.repo || status?.synced_ref !== saved.ref;
}

export interface AdminHubCardProps {
  api: ApiClient;
  /** 来自概览接口的 hub_status，父组件在每次操作后刷新。 */
  status?: HubSyncStatusInfo;
  busy: boolean;
  /** 父组件的统一操作入口：负责忙碌状态、提示信息与刷新数据。 */
  run: (fn: () => Promise<string | void>) => void;
  onSynced?: () => void;
}

/**
 * VBot Hub 远程同步（docs/design/hub-remote-sync.md 第 5、6 节）：
 * 设置保存即生效；换仓库或分支后，需手动同步成功一次，定时器才会自动拉取。
 */
export function AdminHubCard({ api, status, busy, run, onSynced }: AdminHubCardProps) {
  const { t } = useI18n();
  const [saved, setSaved] = useState<HubSettingsInfo | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [repo, setRepo] = useState('');
  const [ref, setRef] = useState('');
  const [pollSec, setPollSec] = useState('');
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const hydrate = (v: HubSettingsInfo) => {
    setSaved(v);
    setRepo(v.repo);
    setRef(v.ref);
    setPollSec(String(v.poll_interval_sec));
    setToken('');
    setClearToken(false);
  };

  useEffect(() => {
    adminApi.getAdminHubSettings(api).then(hydrate, (e) => setFormErr(errorMessageForUi(e)));
  }, [api]);

  const nextRepo = repo.trim();
  const nextRef = ref.trim() || 'main';
  const sec = Number(pollSec.trim());
  const repoChanged = saved !== null && nextRepo !== saved.repo;

  // 换仓库会替换全平台的公共内容，先在应用内确认框里确认。
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saved) return;
    if (nextRepo && !isValidHubRepo(nextRepo)) {
      setFormErr(t('AdminHub.RepoInvalid'));
      return;
    }
    if (!Number.isInteger(sec) || (sec !== 0 && (sec < 60 || sec > 86400))) {
      setFormErr(t('AdminHub.PollIntervalInvalid'));
      return;
    }
    if (repoChanged && nextRepo) setConfirming(true);
    else commit();
  };

  const commit = () => {
    if (!saved) return;
    setConfirming(false);
    setFormErr(null);
    run(async () => {
      // 保存失败的原因显示在卡片内，不依赖页面顶部的横幅（卡片在页面下方，顶部提示容易看不到）。
      try {
        const v = await adminApi.saveAdminHubSettings(api, {
          repo: nextRepo,
          ref: nextRef,
          poll_interval_sec: sec,
          token: token.trim() || undefined,
          clear_token: clearToken || undefined,
        });
        hydrate(v);
        return t(v.repo && (repoChanged || nextRef !== saved.ref) ? 'AdminHub.SavedNeedSync' : 'AdminHub.Saved');
      } catch (e) {
        setFormErr(errorMessageForUi(e));
      }
    });
  };

  const sync = () => {
    setFormErr(null);
    run(async () => {
      try {
        const st = await adminApi.syncAdminHub(api);
        onSynced?.();
        return t('AdminHub.Synced', {
          repo: st.repo, ref: st.ref, templates: st.templates_updated, skills: st.skills_updated, apps: st.apps_updated,
        });
      } catch (e) {
        setFormErr(errorMessageForUi(e));
      }
    });
  };

  const removed = (status?.templates_removed ?? 0) + (status?.skills_removed ?? 0) + (status?.apps_removed ?? 0);
  const expiresMs = status?.token_expires_at ? Date.parse(status.token_expires_at) : NaN;
  const tokenExpiring = Number.isFinite(expiresMs) && expiresMs - Date.now() < TOKEN_WARN_MS;
  const tokenWillClear = saved?.token_configured && !token.trim();
  // 与服务端定时器的条件一致：已保存的仓库+分支必须手动同步成功过一次，才会自动拉取。
  const paused = hubAutoPullPaused(saved, status);
  const autoPull = !saved?.repo
    ? t('AdminHub.AutoPullOff')
    : saved.poll_interval_sec === 0
      ? t('AdminHub.AutoPullManual')
      : paused
        ? t('AdminHub.AutoPullPaused')
        : t('AdminHub.AutoPullEvery', [saved.poll_interval_sec]);
  const row = 'flex justify-between gap-4 border-b border-border/60 pb-2';

  return (
    <section className="grid grid-cols-1 gap-5 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
      <form onSubmit={save} className="space-y-3">
        <div>
          <h2 className="m-0 text-sm font-semibold">{t('AdminHub.Title')}</h2>
          <p className="m-0 mt-1 text-xs text-muted-foreground">{t('AdminHub.Desc')}</p>
        </div>
        {formErr && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{formErr}</div>}
        {paused && saved && (
          <div role="status" className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
            {t('AdminHub.PausedHint', [`${saved.repo}@${saved.ref}`])}
          </div>
        )}
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{t('AdminHub.Repo')}</span>
          <Input value={repo} placeholder="curu-labs/vbot-hub" disabled={busy || !saved} onChange={(e) => setRepo(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{t('AdminHub.Ref')}</span>
          <Input value={ref} placeholder="main" disabled={busy || !saved} onChange={(e) => setRef(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{t('AdminHub.PollInterval')}</span>
          <Input type="number" min={0} max={86400} step={60} value={pollSec} disabled={busy || !saved} onChange={(e) => setPollSec(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{t('AdminHub.Token')}</span>
          <Input
            type="password"
            autoComplete="off"
            value={token}
            disabled={busy || !saved || clearToken}
            placeholder={t(saved?.token_configured ? 'AdminHub.TokenKeep' : 'AdminHub.TokenNone')}
            onChange={(e) => setToken(e.target.value)}
            className="font-mono text-xs"
          />
        </label>
        {saved?.token_configured && (
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">{t('AdminHub.TokenClear')}</span>
            <SwitchControl checked={clearToken} disabled={busy} slot="admin-hub-clear-token" label={t('AdminHub.TokenClearLabel')} onToggle={() => setClearToken((v) => !v)} />
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" size="sm" variant="secondary" disabled={busy || !saved?.repo} onClick={sync}>
            <RefreshCw className="size-3.5" />{t('AdminHub.SyncNow')}
          </Button>
          <Button type="submit" size="sm" disabled={busy || !saved}>
            <Check className="size-3.5" />{t('AdminHub.Save')}
          </Button>
        </div>
      </form>

      <dl className="m-0 space-y-2.5 text-xs">
        <div className={row}>
          <dt className="text-muted-foreground">{t('AdminHub.LiveVersion')}</dt>
          <dd className="m-0 text-right font-mono">
            {status?.synced_repo && status.synced_commit ? (
              <a href={`https://github.com/${status.synced_repo}/commit/${status.synced_commit}`} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                {hubVersionLabel(status)}
              </a>
            ) : hubVersionLabel(status)}
            <div className="text-muted-foreground">{formatTime(status?.synced_at_ms)}</div>
          </dd>
        </div>
        <div className={row}>
          <dt className="text-muted-foreground">{t('AdminHub.LastSync')}</dt>
          <dd className="m-0 text-right">
            {formatTime(status?.last_synced_at_ms)}
            {status?.last_synced_at_ms ? (
              <div className="text-muted-foreground">
                {t('AdminHub.LastSyncCounts', { templates: status.templates_updated, skills: status.skills_updated, apps: status.apps_updated })}
                {removed ? t('AdminHub.LastSyncRemoved', [removed]) : ''}
              </div>
            ) : null}
            {status?.last_error && <div className="text-destructive">{status.last_error}</div>}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-muted-foreground">{t('AdminHub.AutoPull')}</dt>
          <dd className={paused ? 'm-0 text-right text-warning' : 'm-0 text-right'}>{autoPull}</dd>
        </div>
        <div className={row}>
          <dt className="text-muted-foreground">{t('AdminHub.LastCheck')}</dt>
          <dd className="m-0 text-right">
            {formatTime(status?.last_check_at_ms)}
            {status?.last_check_error && <div className="text-destructive">{status.last_check_error}</div>}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t('AdminHub.TokenStatus')}</dt>
          <dd className={tokenExpiring ? 'm-0 text-right text-warning' : 'm-0 text-right'}>
            {saved?.token_configured
              ? t('AdminHub.TokenConfigured', [status?.token_expires_at || t('AdminHub.TokenExpiryUnknown')])
              : t('AdminHub.TokenNone')}
          </dd>
        </div>
      </dl>
      {confirming && (
        <ConfirmAction
          title={t('AdminHub.ConfirmTitle')}
          description={t('AdminHub.ConfirmDesc', [nextRepo]) + (tokenWillClear ? `\n${t('AdminHub.ConfirmTokenCleared')}` : '')}
          confirmLabel={t('AdminHub.ConfirmAction')}
          destructive={false}
          onConfirm={commit}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
