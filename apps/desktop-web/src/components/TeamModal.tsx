import { useEffect, useState } from 'react';
import { BookOpen, Brain, Plug, TriangleAlert, Wrench } from 'lucide-react';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { AppConnectionItem, BotSummary } from '../botClient.ts';
import { botsApi, integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import { AppMark } from './AppMark.tsx';
import { BotAvatar } from './BotAvatar.tsx';
import { BotDetailSkillsSection } from './BotDetailSkillsSection.tsx';
import { BotMemoryScopeSection } from './BotMemoryScopeSection.tsx';
import { SharedProfileSection } from './SharedProfileSection.tsx';
import { TOOL_GROUPS } from './botToolCatalog.ts';

export const TEAM_TABS = ['memory', 'skills', 'tools', 'apps'] as const;
export type TeamTab = typeof TEAM_TABS[number];

export interface TeamModalProps {
  open: boolean;
  controller: CloudBotBridgeController;
  bots: BotSummary[];
  connected: boolean;
  tab: TeamTab;
  onSelectTab: (tab: TeamTab) => void;
  onClose: () => void;
  /** 打开全局「连接应用」弹窗：添加、重新连接、删除都在那里。 */
  onOpenApps: () => void;
  /** 弹窗里有变动时加一，触发重新拉取。 */
  appsRev: number;
}

const TAB_ICONS = { memory: Brain, skills: BookOpen, tools: Wrench, apps: Plug } as const;
const card = 'divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-background';
const chip = 'shrink-0 rounded-sm px-1.5 py-px text-sm';

function EmptyState({ icon: Icon, title, body, action }: {
  icon: typeof Plug; title: string; body: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground [&>svg]:size-5"><Icon /></span>
      <h3 className="m-0 text-lg font-semibold">{title}</h3>
      <p className="m-0 max-w-sm text-base leading-5 text-muted-foreground">{body}</p>
      {action}
    </div>
  );
}

function TeamTools({ zh }: { zh: boolean }) {
  const all = TOOL_GROUPS.flatMap((g) => g.tools);
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-muted-foreground tabular-nums">
        {zh ? `共 ${all.length} 个工具，其中 ${all.filter((t) => t.readOnly).length} 个只读` : `${all.length} tools, ${all.filter((t) => t.readOnly).length} read-only`}
      </p>
      {TOOL_GROUPS.map((group) => (
        <section key={group.id} aria-label={zh ? group.title : group.titleEn} className="flex flex-col gap-1.5">
          <h3 className="m-0 px-1 text-base font-semibold">{zh ? group.title : group.titleEn}</h3>
          <ul className={cn(card, 'm-0 list-none p-0')}>
            {group.tools.map((t) => (
              <li key={t.name} className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 truncate text-base font-medium">{zh ? t.title : t.titleEn}</span>
                  <span className="min-w-0 truncate font-mono text-sm text-muted-foreground">{t.name}</span>
                  <span className={cn(chip, 'ml-auto', t.readOnly ? 'bg-muted text-muted-foreground' : 'bg-warning/10 text-warning')}>
                    {t.readOnly ? (zh ? '只读' : 'Read-only') : (zh ? '会产生改动' : 'Makes changes')}
                  </span>
                </div>
                <p className="m-0 mt-0.5 text-sm leading-5 text-muted-foreground">{zh ? t.desc : t.descEn}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TeamApps({ conns, grantedTo, err, connected, onOpenApps, zh }: {
  conns: AppConnectionItem[] | null;
  grantedTo: Record<string, BotSummary[]>;
  err: string | null;
  connected: boolean;
  onOpenApps: () => void;
  zh: boolean;
}) {
  const broken = conns?.filter((c) => c.status !== 'ok').length ?? 0;
  const manage = (
    <Button type="button" size="sm" variant="outline" disabled={!connected} onClick={onOpenApps}>
      {zh ? '管理应用连接' : 'Manage connections'}
    </Button>
  );
  return (
    <div className="flex flex-col gap-3">
      {conns && conns.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground tabular-nums">
            {zh ? `已连接 ${conns.length} 个应用` : `${conns.length} connected`}
          </span>
          {manage}
        </div>
      )}
      {err && <Alert variant="destructive"><AlertDescription className="[overflow-wrap:anywhere]">{err}</AlertDescription></Alert>}
      {broken > 0 && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3">
          <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-base font-medium">{zh ? `${broken} 个应用连接需要检查` : `${broken} connection${broken > 1 ? 's' : ''} need attention`}</div>
            <div className="text-sm text-muted-foreground">{zh ? '同事暂时无法使用这些应用，重新连接后即可恢复。' : 'Teammates can’t use these apps until you reconnect them.'}</div>
          </div>
        </div>
      )}
      {conns?.length === 0 ? (
        <EmptyState
          icon={Plug}
          title={zh ? '还没有连接应用' : 'No apps connected'}
          body={zh ? '连接 GitHub、飞书等账号后，再选择要授权给哪些同事。' : 'Connect accounts such as GitHub, then choose which teammates can use them.'}
          action={manage}
        />
      ) : conns && (
        <>
          <ul className={cn(card, 'm-0 list-none p-0')}>
            {conns.map((c) => {
              const who = grantedTo[c.connection_id] ?? [];
              const ok = c.status === 'ok';
              return (
                <li key={c.connection_id} className="flex items-center gap-3 px-4 py-3">
                  <AppMark slug={c.slug} name={c.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-base font-medium">{c.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
                        <i className={cn('size-1.5 rounded-full', ok ? 'bg-success' : 'bg-destructive')} aria-hidden />
                        {ok ? (zh ? '正常' : 'Working') : (zh ? '需要检查' : 'Needs attention')}
                      </span>
                    </div>
                    {c.endpoint_url && <div className="truncate font-mono text-sm text-muted-foreground">{c.endpoint_url}</div>}
                  </div>
                  {who.length === 0 ? (
                    <span className="shrink-0 text-sm text-muted-foreground">{zh ? '未授权给同事' : 'Not granted'}</span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-2" title={who.map((b) => b.name).join(zh ? '、' : ', ')}>
                      <span className="flex -space-x-1.5" aria-hidden>
                        {who.slice(0, 4).map((b) => (
                          <BotAvatar key={b.bot_id} bot={b} size={20} className="rounded-full bg-background ring-2 ring-background" />
                        ))}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {zh ? `${who.length} 位同事可用` : `${who.length} teammate${who.length > 1 ? 's' : ''}`}
                        <span className="sr-only">: {who.map((b) => b.name).join(', ')}</span>
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

export function TeamModal({ open, controller, bots, connected, tab, onSelectTab, onClose, onOpenApps, appsRev }: TeamModalProps) {
  const zh = useI18n().language.startsWith('zh');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conns, setConns] = useState<AppConnectionItem[] | null>(null);
  const [grantedTo, setGrantedTo] = useState<Record<string, BotSummary[]>>({});
  const [connErr, setConnErr] = useState<string | null>(null);

  // 放在弹窗层：左侧「应用连接」的告警点和页签内容共用同一份数据；弹窗关着时不请求。
  useEffect(() => {
    if (!open || !connected) return;
    let cancelled = false;
    (async () => {
      try {
        const api = controller.api;
        const res = await integrationsApi.listEcosystemConnections(api);
        const lists = await Promise.all(bots.map((b) =>
          botsApi.listBotGrants(api, b.bot_id)
            .then((r) => ({ bot: b, grants: Array.isArray(r?.grants) ? r.grants : [] }))));
        if (cancelled) return;
        const map: Record<string, BotSummary[]> = {};
        for (const { bot, grants } of lists) {
          for (const g of grants) if (g.enabled) (map[g.connection.connection_id] ??= []).push(bot);
        }
        setConns(Array.isArray(res?.connections) ? res.connections : []);
        setGrantedTo(map);
        setConnErr(null);
      } catch (e) {
        if (!cancelled) setConnErr(errorMessageForUi(e));
      }
    })();
    return () => { cancelled = true; };
  }, [bots, connected, controller, appsRev, open]);

  const meta: Record<TeamTab, { label: string; title: string; desc: string }> = {
    memory: {
      label: zh ? '记忆' : 'Memory',
      title: zh ? '团队记忆' : 'Team memory',
      desc: zh ? '每位同事每轮对话都会读到这些内容。只写全员通用的约定，不要写密码或密钥。' : 'Every teammate reads this in every conversation. Keep it to shared conventions; never store passwords or keys.',
    },
    skills: {
      label: zh ? '技能' : 'Skills',
      title: zh ? '共享技能' : 'Shared skills',
      desc: zh ? '写给同事的步骤说明，遇到对应场景时会照着做，所有同事都能用。' : 'Step-by-step guides your teammates follow when a situation matches. Available to everyone.',
    },
    tools: {
      label: zh ? '工具' : 'Tools',
      title: zh ? '共享工具' : 'Shared tools',
      desc: zh ? '所有同事都能使用的内置工具。每位同事能用哪些，在同事自己的设定里配置。' : 'Built-in tools every teammate can use. What each teammate may use is set in their own settings.',
    },
    apps: {
      label: zh ? '应用连接' : 'Apps',
      title: zh ? '应用连接' : 'App connections',
      desc: zh ? '账号下已连接的应用，以及授权给了哪些同事。' : 'Apps connected to your account and which teammates can use them.',
    },
  };
  const attention = conns?.some((c) => c.status !== 'ok') ?? false;
  const select = (t: TeamTab) => { setStatus(null); setError(null); onSelectTab(t); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* 左侧导航 + 右侧内容；窄屏时导航变成顶部横条 */}
      <DialogContent
        data-slot="team-modal"
        className="flex h-[min(88dvh,46rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(56rem,calc(100%-2rem))] sm:flex-row"
      >
        <aside className="flex shrink-0 flex-col gap-3 border-b border-border bg-muted/40 p-3 sm:w-52 sm:border-r sm:border-b-0">
          <div className="px-2.5 pt-1.5">
            <DialogTitle className="m-0 text-lg leading-6 font-semibold">{zh ? '团队' : 'Team'}</DialogTitle>
            <DialogDescription className="m-0 text-sm leading-5">
              {zh ? '你的所有同事共享的内容。' : 'What all your teammates share.'}
            </DialogDescription>
          </div>
          <nav aria-label={zh ? '团队内容' : 'Team sections'} className="flex gap-1 overflow-x-auto sm:flex-col">
            {TEAM_TABS.map((t) => {
              const Icon = TAB_ICONS[t];
              const active = t === tab;
              return (
                <button key={t} type="button" aria-current={active ? 'page' : undefined} onClick={() => select(t)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-base whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:stroke-[1.65]',
                    active ? 'bg-accent font-semibold text-foreground [&>svg]:text-link' : 'text-muted-foreground hover:bg-foreground/6 hover:text-foreground',
                  )}>
                  <Icon />
                  <span>{meta[t].label}</span>
                  {t === 'apps' && attention && (
                    <i className="ml-auto size-1.5 rounded-full bg-destructive" role="img" aria-label={zh ? '有连接需要检查' : 'A connection needs attention'} />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <section aria-labelledby="team-section-title" className="min-h-0 flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-6">
          <header className="pr-8">
            <h2 id="team-section-title" className="m-0 text-[length:calc(17px*var(--vc-font-scale,1))] leading-6 font-semibold">{meta[tab].title}</h2>
            <p className="mt-0.5 mb-0 max-w-xl text-base leading-5 text-muted-foreground">{meta[tab].desc}</p>
          </header>
          {error && <Alert variant="destructive"><AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription></Alert>}
          {status && <Alert><AlertDescription>{status}</AlertDescription></Alert>}
          {tab === 'memory' && (
            <>
              <BotMemoryScopeSection scope="team" controller={controller} onStatus={setStatus} onError={setError} />
              <SharedProfileSection controller={controller} onError={setError} />
            </>
          )}
          {tab === 'skills' && <BotDetailSkillsSection controller={controller} onStatus={setStatus} onError={setError} />}
          {tab === 'tools' && <TeamTools zh={zh} />}
          {tab === 'apps' && <TeamApps conns={conns} grantedTo={grantedTo} err={connErr} connected={connected} onOpenApps={onOpenApps} zh={zh} />}
        </section>
      </DialogContent>
    </Dialog>
  );
}
