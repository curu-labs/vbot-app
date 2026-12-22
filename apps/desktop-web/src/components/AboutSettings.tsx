import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { aboutRow, openReleases, RELEASES_URL, updateErrorText } from '../desktopUpdateModel.ts';
import type { useDesktopUpdate } from '../useDesktopUpdate.ts';
import { Card, Row } from './AppearanceSettings.tsx';
import appIcon from '../../../../crates/vbot-desktop/icons/source/app.svg'; // 与桌面壳图标同一份母版

/** 参考 DS Bot 的「关于」页：版本名片、更新行（说明 + 唯一主操作）、自动更新开关、链接。 */
export function AboutSettings({ update }: { update: ReturnType<typeof useDesktopUpdate> }) {
  const zh = useI18n().language.startsWith('zh');
  const [checked, setChecked] = useState(false);
  const { state } = update;
  const row = state?.supported ? aboutRow(state, checked) : null;
  const error = update.error ?? updateErrorText(state, zh);
  const pct = state?.progress.total ? Math.min(100, Math.round((state.progress.downloaded / state.progress.total) * 100)) : null;
  const busy = state?.status === 'checking' || state?.status === 'downloading' || state?.status === 'installing';

  const act = {
    check: () => { void update.check().then(() => setChecked(true)); },
    download: () => { void update.download(); },
    restart: () => { if (state?.newVersion) void update.install(state.newVersion); },
  };
  const label = {
    check: zh ? '检查更新' : 'Check for updates',
    download: zh ? '下载更新' : 'Download',
    restart: zh ? '重启并更新' : 'Restart & update',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3.5 rounded-xl border border-border bg-card p-4">
        <img src={appIcon} alt="" aria-hidden className="size-14 shrink-0" />
        <div className="min-w-0">
          <div className="text-base font-semibold leading-snug">VBot</div>
          <div className="text-xs tabular-nums text-muted-foreground">
            {zh ? '版本' : 'Version'} {state?.currentVersion || '-'}
          </div>
        </div>
      </div>

      <Card title={zh ? '更新' : 'Updates'}>
        {row && state ? (
          <>
            <div>
              <Row
                label="VBot"
                hint={(
                  <>
                    {row.hint && <span>{row.hint[zh ? 0 : 1]}</span>}
                    {row.hint && pct !== null && state.status === 'downloading' && <span className="tabular-nums"> {pct}%</span>}
                    {state.status === 'downloaded' && state.runningTerminals > 0 && (
                      <span className="block text-destructive">
                        {zh ? `重启会中断 ${state.runningTerminals} 个正在运行的终端/任务。` : `Restarting will interrupt ${state.runningTerminals} running terminal(s)/task(s).`}
                      </span>
                    )}
                    {error && <span role="alert" className="block text-destructive">{error}</span>}
                  </>
                )}
              >
                {row.button && (
                  <Button size="sm" variant={row.button === 'check' ? 'outline' : 'default'} disabled={busy} onClick={act[row.button]}>
                    {label[row.button]}
                  </Button>
                )}
              </Row>
              {state.status === 'downloading' && (
                <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}
                  className="mx-4 mb-3 h-1 overflow-hidden rounded-full bg-muted">
                  <div className={pct === null ? 'h-full w-1/3 animate-pulse bg-primary' : 'h-full bg-primary transition-[width] duration-300'}
                    style={pct === null ? undefined : { width: `${pct}%` }} />
                </div>
              )}
            </div>
            <Row label={zh ? '自动更新' : 'Automatic updates'} hint={zh ? '有新版本时在后台下载，下载完成后提示重启。' : 'Download new versions in the background and ask you to restart.'}>
              <SwitchControl slot="auto-update" label={zh ? '自动更新' : 'Automatic updates'}
                checked={state.autoUpdate} onToggle={() => void update.setAutoUpdate(!state.autoUpdate)} />
            </Row>
          </>
        ) : (
          <Row label="VBot" hint={zh ? '当前构建不支持自动更新。' : 'Automatic updates are not available in this build.'} />
        )}
      </Card>

      <Card title={zh ? '链接' : 'Links'}>
        <Row label={zh ? '发布说明' : 'Release notes'} hint={zh ? '在浏览器中查看每个版本的更新内容。' : 'See what changed in each version.'}>
          <a href={RELEASES_URL} onClick={openReleases}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <ExternalLink className="size-3.5" />{zh ? '打开' : 'Open'}
          </a>
        </Row>
      </Card>
    </div>
  );
}
