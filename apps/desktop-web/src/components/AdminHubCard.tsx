import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import type { ApiClient } from '../api/client.ts';
import { adminApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { HubSettingsInfo, HubSyncStatusInfo } from '../botClient.ts';

const TOKEN_WARN_MS = 30 * 24 * 3600 * 1000;

function formatTime(ms?: number): string {
  return ms && ms > 0 ? new Date(ms).toLocaleString() : '—';
}

/** 线上内容来自哪个仓库的哪次提交，例如 `curu-labs/vbot-hub@main · 3e01202`。 */
export function hubVersionLabel(st: HubSyncStatusInfo | undefined, zh: boolean): string {
  if (!st?.synced_repo) return zh ? '尚未同步' : 'Not synced yet';
  return `${st.synced_repo}@${st.synced_ref || 'main'} · ${(st.synced_commit || '').slice(0, 7) || '—'}`;
}

export interface AdminHubCardProps {
  api: ApiClient;
  /** 来自概览接口的 hub_status，父组件在每次操作后刷新。 */
  status?: HubSyncStatusInfo;
  busy: boolean;
  zh: boolean;
  /** 父组件的统一操作入口：负责忙碌状态、提示信息与刷新数据。 */
  run: (fn: () => Promise<string | void>) => void;
  onSynced?: () => void;
}

/**
 * VBot Hub 远程同步（docs/design/hub-remote-sync.md 第 5、6 节）：
 * 设置保存即生效；换仓库或分支后，需手动同步成功一次，定时器才会自动拉取。
 */
export function AdminHubCard({ api, status, busy, zh, run, onSynced }: AdminHubCardProps) {
  const [saved, setSaved] = useState<HubSettingsInfo | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [repo, setRepo] = useState('');
  const [ref, setRef] = useState('');
  const [pollSec, setPollSec] = useState('');
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);

  const hydrate = (v: HubSettingsInfo) => {
    setSaved(v);
    setRepo(v.repo);
    setRef(v.ref);
    setPollSec(String(v.poll_interval_sec));
    setToken('');
    setClearToken(false);
  };

  useEffect(() => {
    adminApi.getAdminHubSettings(api).then(hydrate, (e) => setLoadErr(errorMessageForUi(e)));
  }, [api]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saved) return;
    const nextRepo = repo.trim();
    const nextRef = ref.trim() || 'main';
    const sec = Number(pollSec.trim());
    if (!Number.isInteger(sec) || (sec !== 0 && (sec < 60 || sec > 86400))) {
      setLoadErr(zh ? '自动拉取间隔需为 0（只手动同步）或 60～86400 秒' : 'Interval must be 0 (manual only) or 60..86400 seconds');
      return;
    }
    const repoChanged = nextRepo !== saved.repo;
    if (repoChanged && nextRepo && !window.confirm(zh
      ? `将把全平台的公共技能、员工模板和 MCP 目录来源改为 ${nextRepo}，确定吗？${saved.token_configured && !token.trim() ? '\n已配置的令牌会被清除。' : ''}`
      : `Public skills, templates and the MCP catalog for the whole platform will come from ${nextRepo}. Continue?`)) {
      return;
    }
    setLoadErr(null);
    run(async () => {
      const v = await adminApi.saveAdminHubSettings(api, {
        repo: nextRepo,
        ref: nextRef,
        poll_interval_sec: sec,
        token: token.trim() || undefined,
        clear_token: clearToken || undefined,
      });
      hydrate(v);
      if (v.repo && (repoChanged || nextRef !== saved.ref)) {
        return zh ? '已保存。新的仓库或分支需要先点“立即同步”成功一次，之后才会自动拉取。' : 'Saved. Run “Sync now” once for the new repo/ref before automatic pulls resume.';
      }
      return zh ? 'Hub 设置已保存并立即生效' : 'Hub settings saved';
    });
  };

  const sync = () =>
    run(async () => {
      const st = await adminApi.syncAdminHub(api);
      onSynced?.();
      return zh
        ? `已同步 ${st.repo}@${st.ref}：更新模板 ${st.templates_updated}、技能 ${st.skills_updated}、MCP ${st.apps_updated}`
        : `Synced ${st.repo}@${st.ref}: ${st.templates_updated} templates, ${st.skills_updated} skills, ${st.apps_updated} MCP apps updated`;
    });

  const removed = (status?.templates_removed ?? 0) + (status?.skills_removed ?? 0) + (status?.apps_removed ?? 0);
  const expiresMs = status?.token_expires_at ? Date.parse(status.token_expires_at) : NaN;
  const tokenExpiring = Number.isFinite(expiresMs) && expiresMs - Date.now() < TOKEN_WARN_MS;
  const row = 'flex justify-between gap-4 border-b border-border/60 pb-2';

  return (
    <section className="grid grid-cols-1 gap-5 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
      <form onSubmit={save} className="space-y-3">
        <div>
          <h2 className="m-0 text-sm font-semibold">{zh ? 'VBot Hub 远程同步' : 'VBot Hub Remote Sync'}</h2>
          <p className="m-0 mt-1 text-xs text-muted-foreground">
            {zh
              ? '从 GitHub 仓库拉取公共技能、员工模板和 MCP 目录。保存即生效；管理员改过的条目不会被覆盖。'
              : 'Pull public skills, templates and the MCP catalog from GitHub. Applied on save; admin edits are kept.'}
          </p>
        </div>
        {loadErr && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{loadErr}</div>}
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{zh ? '仓库（组织/仓库，留空即停用）' : 'Repository (owner/name, empty disables)'}</span>
          <Input value={repo} placeholder="curu-labs/vbot-hub" disabled={busy || !saved} onChange={(e) => setRepo(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{zh ? '分支或版本号' : 'Branch or tag'}</span>
          <Input value={ref} placeholder="main" disabled={busy || !saved} onChange={(e) => setRef(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{zh ? '自动拉取间隔（秒，0 表示只手动同步）' : 'Auto-pull interval (seconds, 0 = manual only)'}</span>
          <Input type="number" min={0} max={86400} step={60} value={pollSec} disabled={busy || !saved} onChange={(e) => setPollSec(e.target.value)} className="font-mono text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-foreground">{zh ? 'GitHub 只读令牌（私有仓库才需要）' : 'GitHub read-only token (private repos only)'}</span>
          <Input
            type="password"
            autoComplete="off"
            value={token}
            disabled={busy || !saved || clearToken}
            placeholder={saved?.token_configured ? (zh ? '已配置，留空保持不变' : 'Configured; leave empty to keep') : (zh ? '未配置' : 'Not configured')}
            onChange={(e) => setToken(e.target.value)}
            className="font-mono text-xs"
          />
        </label>
        {saved?.token_configured && (
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">{zh ? '清除已配置的令牌' : 'Clear the configured token'}</span>
            <SwitchControl checked={clearToken} disabled={busy} slot="admin-hub-clear-token" label={zh ? '清除令牌' : 'Clear token'} onToggle={() => setClearToken((v) => !v)} />
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" size="sm" variant="secondary" disabled={busy || !saved?.repo} onClick={sync}>
            <RefreshCw className="size-3.5" />{zh ? '立即同步' : 'Sync now'}
          </Button>
          <Button type="submit" size="sm" disabled={busy || !saved}>
            <Check className="size-3.5" />{zh ? '保存' : 'Save'}
          </Button>
        </div>
      </form>

      <dl className="m-0 space-y-2.5 text-xs">
        <div className={row}>
          <dt className="text-muted-foreground">{zh ? '线上当前版本' : 'Live version'}</dt>
          <dd className="m-0 text-right font-mono">
            {status?.synced_repo && status.synced_commit ? (
              <a href={`https://github.com/${status.synced_repo}/commit/${status.synced_commit}`} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                {hubVersionLabel(status, zh)}
              </a>
            ) : hubVersionLabel(status, zh)}
            <div className="text-muted-foreground">{formatTime(status?.synced_at_ms)}</div>
          </dd>
        </div>
        <div className={row}>
          <dt className="text-muted-foreground">{zh ? '最近一次同步' : 'Last sync'}</dt>
          <dd className="m-0 text-right">
            {formatTime(status?.last_synced_at_ms)}
            {status?.last_synced_at_ms ? (
              <div className="text-muted-foreground">
                {zh
                  ? `更新 模板 ${status.templates_updated} · 技能 ${status.skills_updated} · MCP ${status.apps_updated}${removed ? ` · 下架 ${removed}` : ''}`
                  : `Updated ${status.templates_updated} templates · ${status.skills_updated} skills · ${status.apps_updated} MCP${removed ? ` · ${removed} removed` : ''}`}
              </div>
            ) : null}
            {status?.last_error && <div className="text-destructive">{status.last_error}</div>}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-muted-foreground">{zh ? '最近一次检查（本实例）' : 'Last check (this instance)'}</dt>
          <dd className="m-0 text-right">
            {formatTime(status?.last_check_at_ms)}
            {status?.last_check_error && <div className="text-destructive">{status.last_check_error}</div>}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{zh ? '令牌' : 'Token'}</dt>
          <dd className={tokenExpiring ? 'm-0 text-right text-warning' : 'm-0 text-right'}>
            {saved?.token_configured
              ? `${zh ? '已配置' : 'Configured'} · ${zh ? '过期时间' : 'expires'} ${status?.token_expires_at || (zh ? '未知' : 'unknown')}`
              : (zh ? '未配置' : 'Not configured')}
          </dd>
        </div>
      </dl>
    </section>
  );
}
