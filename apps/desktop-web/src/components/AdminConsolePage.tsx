import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bot,
  CalendarClock,
  Check,
  ClipboardList,
  Cpu,
  Database,
  Globe,
  Inbox,
  Laptop,
  Pause,
  Play,
  Plug,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  SunMoon,
  Trash2,
  Users,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { WindowControls } from './WindowControls';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { ApiClient } from '../api/client.ts';
import { adminApi } from '../api/domains/index.ts';
import { errorMessageForUi, isApiError } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import type {
  AdminAuditLogItem,
  AdminMachineItem,
  AdminMachinesListInfo,
  AdminOperationsInfo,
  AdminSettingsInfo,
  AdminSystemStatusInfo,
} from '../botClient.ts';
import { AdminConsoleSection } from './AdminConsoleSection.tsx';
import {
  type AdminPageSection,
  adminPathForSection,
  adminSectionFromPath,
  isAdminRoutePath,
} from './adminRoute.ts';

export {
  type AdminPageSection,
  adminPathForSection,
  adminSectionFromPath,
  isAdminRoutePath,
};

type AdminOverview = components['schemas']['AdminOverviewResponse'];

/** 管理后台首屏并发加载的各数据块。 */
export type AdminDataKey = 'overview' | 'system' | 'machines' | 'settings' | 'operations' | 'audit';

export interface AdminConsoleData {
  overview: AdminOverview | null;
  systemStatus: AdminSystemStatusInfo | null;
  machines: AdminMachinesListInfo | null;
  settings: AdminSettingsInfo | null;
  operations: AdminOperationsInfo | null;
  auditLogs: AdminAuditLogItem[];
  /** 各数据块各自的失败原因；某块失败不影响其他块展示。 */
  errors: Partial<Record<AdminDataKey, unknown>>;
}

/**
 * 并发拉取管理后台全部数据块，用 allSettled 隔离失败：
 * 契约尚未提供的接口（系统状态 / 云电脑列表 / 平台配置 / 运维 / 审计）会以 Unsupported 失败，
 * 只记录到 errors 中由对应分区展示提示，不会让概览、用户等已支持的分区一起变空。
 */
export async function loadAdminConsoleData(api: ApiClient): Promise<AdminConsoleData> {
  // 后五个接口契约中尚无对应定义，返回类型为 unknown，这里沿用旧协议的数据形状（botClient.ts）。
  const [ov, sys, mach, st, ops, aud] = await Promise.allSettled([
    adminApi.getAdminOverview(api),
    adminApi.getAdminSystemStatus(api) as Promise<AdminSystemStatusInfo>,
    adminApi.listAdminMachines(api) as Promise<AdminMachinesListInfo>,
    adminApi.getAdminSettings(api) as Promise<AdminSettingsInfo>,
    adminApi.listAdminOperations(api) as Promise<AdminOperationsInfo>,
    adminApi.listAdminAuditLogs(api, { limit: 150 }) as Promise<{ logs: AdminAuditLogItem[] }>,
  ]);
  const errors: AdminConsoleData['errors'] = {};
  const take = <T,>(key: AdminDataKey, r: PromiseSettledResult<T>): T | null => {
    if (r.status === 'fulfilled') return r.value;
    errors[key] = r.reason;
    return null;
  };
  const audit = take('audit', aud);
  return {
    overview: take('overview', ov),
    systemStatus: take('system', sys),
    machines: take('machines', mach),
    settings: take('settings', st),
    operations: take('operations', ops),
    auditLogs: Array.isArray(audit?.logs) ? audit.logs : [],
    errors,
  };
}

/** 契约尚未提供的功能（服务端返回 Unsupported）。 */
function isUnsupportedError(err: unknown): boolean {
  return isApiError(err) && err.isUnsupported;
}

/** 平台配置保存接口契约中尚无：保存按钮直接禁用并提示，而不是点击后才报错。契约补上后改为 true。 */
const SETTINGS_SAVE_SUPPORTED: boolean = false;

function unsupportedHint(zh: boolean): string {
  return zh ? '暂不支持：服务端尚未提供该功能' : 'Not supported yet: the server does not provide this feature';
}

/**
 * 分区级加载结果提示：Unsupported 显示中性的“暂不支持”占位，其他错误显示可读错误信息。
 * 样式沿用本页已有的空状态文字与错误条。
 */
function SectionLoadNotice({ error, zh }: { error: unknown; zh: boolean }) {
  if (error === undefined) return null;
  if (isUnsupportedError(error)) {
    return (
      <p role="status" className="m-0 rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
        {unsupportedHint(zh)}
      </p>
    );
  }
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
      {errorMessageForUi(error)}
    </div>
  );
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatUptime(sec: number, zh: boolean): string {
  if (sec < 60) return zh ? `${sec} 秒` : `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return zh ? `${mins} 分钟` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return zh ? `${hrs} 小时 ${mins % 60} 分` : `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return zh ? `${days} 天 ${hrs % 24} 小时` : `${days}d ${hrs % 24}h`;
}

function formatTime(ms: number): string {
  if (!ms || ms <= 0) return '—';
  return new Date(ms).toLocaleString();
}

export interface AdminConsolePageProps {
  controller: CloudBotBridgeController;
  connected: boolean;
  isAdmin: boolean;
  isDesktopHost?: boolean;
  localLoginEnabled: boolean;
  ssoAvailable?: boolean;
  devLoginEnabled?: boolean;
  providerName?: string;
  section: AdminPageSection;
  onSelectSection: (section: AdminPageSection) => void;
  onExitAdmin: () => void;
  onOpenConnect: () => void;
  onToggleTheme: () => void;
  onTemplatesChanged?: () => void;
}

export function AdminConsolePage({
  controller,
  connected,
  isAdmin,
  isDesktopHost = false,
  localLoginEnabled,
  ssoAvailable = false,
  devLoginEnabled = false,
  providerName,
  section,
  onSelectSection,
  onExitAdmin,
  onOpenConnect,
  onToggleTheme,
  onTemplatesChanged,
}: AdminConsolePageProps) {
  const zh = useI18n().language.startsWith('zh');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [systemStatus, setSystemStatus] = useState<AdminSystemStatusInfo | null>(null);
  const [machinesData, setMachinesData] = useState<AdminMachinesListInfo | null>(null);
  const [settingsData, setSettingsData] = useState<AdminSettingsInfo | null>(null);
  const [opsData, setOpsData] = useState<AdminOperationsInfo | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [loadErrors, setLoadErrors] = useState<AdminConsoleData['errors']>({});

  // Machines search
  const [machineQuery, setMachineQuery] = useState('');

  // Settings form state
  const [orgTPM, setOrgTPM] = useState('');
  const [userTPM, setUserTPM] = useState('');
  const [maxTurns, setMaxTurns] = useState('');
  const [allowPrivateMCP, setAllowPrivateMCP] = useState(false);

  // Operations sub-tab & audit filter
  const [opsTab, setOpsTab] = useState<'schedules' | 'tasks' | 'pending' | 'audit'>('schedules');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  // Standalone browser local-account login state (shown when disconnected)
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState<string | null>(null);

  const handleLocalAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy || !localLoginEnabled) return;
    if (!loginUser.trim() || !loginPass) {
      setLoginErr(zh ? '请输入管理员用户名和密码' : 'Enter username and password');
      return;
    }
    setLoginBusy(true);
    setLoginErr(null);
    try {
      const serverUrl = controller.getSnapshot().config.serverUrl || window.location.origin;
      const httpOrigin = serverUrl.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/+$/, '');
      const resp = await fetch(`${httpOrigin}/auth/local/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser.trim(), password: loginPass }),
      });
      const body = (await resp.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!resp.ok || !body.token) {
        throw new Error(body.error || (zh ? '用户名或密码错误' : 'Invalid username or password'));
      }
      controller.updateConfig({ authToken: body.token });
      controller.connect();
    } catch (cause) {
      setLoginErr(cause instanceof Error ? cause.message : (zh ? '登录失败' : 'Sign-in failed'));
    } finally {
      setLoginBusy(false);
    }
  };

  const hydrateSettingsForm = useCallback((st: AdminSettingsInfo) => {
    setOrgTPM(String(st.quotas.max_tpm_per_org));
    setUserTPM(String(st.quotas.max_tpm_per_user));
    setMaxTurns(String(st.quotas.max_turns_per_user));
    setAllowPrivateMCP(Boolean(st.quotas.allow_private_mcp));
  }, []);

  const loadAll = useCallback(async () => {
    if (!connected || !isAdmin) return;
    setLoading(true);
    setErr(null);
    try {
      // 失败已按分区收集在 data.errors 中，这里不会整体抛错。
      const data = await loadAdminConsoleData(controller.api);
      setOverview(data.overview);
      setSystemStatus(data.systemStatus);
      setMachinesData(data.machines);
      setSettingsData(data.settings);
      if (data.settings) hydrateSettingsForm(data.settings);
      setOpsData(data.operations);
      setAuditLogs(data.auditLogs);
      setLoadErrors(data.errors);
    } finally {
      setLoading(false);
    }
  }, [connected, controller, hydrateSettingsForm, isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runAction = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const notice = await fn();
      await loadAll();
      if (notice) setMsg(notice);
    } catch (e) {
      setErr(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  // 契约中云电脑 ID 即 SandboxInstance.sandbox_id（MachineStatusResponse.machine_id 与之相同），放在路径参数里。
  // 契约仅支持 start / stop，旧的 destroy 操作已移除。
  const controlMachine = (m: AdminMachineItem, action: 'start' | 'stop') =>
    void runAction(async () => {
      await adminApi.controlAdminMachine(controller.api, m.sandbox_id, {
        org_id: m.org_id,
        user_id: m.owner_user_id,
        action,
      });
      return action === 'start'
        ? (zh ? `已唤醒云电脑 ${m.sandbox_id}` : `Woke machine ${m.sandbox_id}`)
        : (zh ? `已休眠云电脑 ${m.sandbox_id}` : `Hibernated machine ${m.sandbox_id}`);
    });

  const saveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SETTINGS_SAVE_SUPPORTED) return;
    const parsedOrg = Number(orgTPM.trim());
    const parsedUser = Number(userTPM.trim());
    const parsedTurns = Number(maxTurns.trim());
    if (!Number.isInteger(parsedOrg) || parsedOrg < 1000) {
      setErr(zh ? '单组织 TPM 必须是 ≥ 1000 的整数' : 'Org TPM must be an integer >= 1000');
      return;
    }
    if (!Number.isInteger(parsedUser) || parsedUser < 1000) {
      setErr(zh ? '单用户 TPM 必须是 ≥ 1000 的整数' : 'User TPM must be an integer >= 1000');
      return;
    }
    if (!Number.isInteger(parsedTurns) || parsedTurns < 1 || parsedTurns > 100) {
      setErr(zh ? '单用户并发回合上限必须是 1 到 100 之间的整数' : 'Max turns per user must be 1..100');
      return;
    }
    void runAction(async () => {
      await adminApi.saveAdminSettings(controller.api, {
        max_tpm_per_org: parsedOrg,
        max_tpm_per_user: parsedUser,
        max_turns_per_user: parsedTurns,
        allow_private_mcp: allowPrivateMCP,
      });
      return zh ? '平台配置已保存并立即生效' : 'Platform settings saved and applied';
    });
  };

  const filteredMachines = useMemo(() => {
    const list = machinesData?.machines ?? [];
    const q = machineQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.sandbox_id.toLowerCase().includes(q) ||
        m.owner_user_id.toLowerCase().includes(q) ||
        m.status.toLowerCase().includes(q) ||
        m.driver.toLowerCase().includes(q),
    );
  }, [machineQuery, machinesData?.machines]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditActionFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor_user_id.toLowerCase().includes(q) ||
        l.target_id.toLowerCase().includes(q),
    );
  }, [auditActionFilter, auditLogs]);

  const navGroups: Array<{
    heading: string;
    items: Array<{ id: AdminPageSection; label: string; icon: typeof Activity; badge?: string | number }>;
  }> = [
    {
      heading: zh ? '平台运维 (controld)' : 'Control Plane',
      items: [
        { id: 'overview', label: zh ? '系统概览' : 'Overview', icon: Activity },
        {
          id: 'machines',
          label: zh ? '云电脑与 Runner' : 'Machines & Runners',
          icon: Server,
          badge: machinesData ? `${machinesData.runners.length}` : undefined,
        },
        { id: 'settings', label: zh ? '平台配置与配额' : 'Settings & Quotas', icon: SlidersHorizontal },
        {
          id: 'operations',
          label: zh ? '运维与审计' : 'Operations & Audit',
          icon: ClipboardList,
          badge: opsData?.pending_actions.length || undefined,
        },
      ],
    },
    {
      heading: zh ? '资源与租户' : 'Directory & Resources',
      items: [
        { id: 'users', label: zh ? '用户管理' : 'Users', icon: Users, badge: overview?.users.length },
        { id: 'apps', label: zh ? '应用目录' : 'App Catalog', icon: Plug, badge: overview?.catalog_apps.length },
        { id: 'bots', label: zh ? '同事模板' : 'Bot Templates', icon: Bot, badge: overview?.market.length },
        { id: 'skills', label: zh ? '公共技能' : 'Public Skills', icon: Sparkles, badge: overview?.public_skills.length },
      ],
    },
  ];

  const sectionMeta: Record<AdminPageSection, { title: string; desc: string }> = {
    overview: {
      title: zh ? '系统运行概览' : 'System Overview',
      desc: zh ? '查看 controld 运行状态、全组织用量指标与外部 Hub 同步状态。' : 'Monitor controld runtime health, org metrics and hub sync.',
    },
    machines: {
      title: zh ? '云电脑与 Runner 池' : 'Machines & Runners',
      desc: zh ? '管理持久云沙箱实例与实时在线的云电脑 / 桌面设备 Runner。' : 'Inspect and control persistent cloud sandboxes and online runners.',
    },
    settings: {
      title: zh ? '平台配置与配额策略' : 'Settings & Quotas',
      desc: zh ? '在线调整限流与安全策略（持久化并即时生效），查看当前网关与认证配置。' : 'Manage live persistent quotas, private MCP policy and runtime configuration.',
    },
    operations: {
      title: zh ? '全局运维与审计日志' : 'Operations & Audit',
      desc: zh ? '观测全组织定时任务、后台任务、待处理队列及管理员操作审计记录。' : 'Inspect org schedules, background tasks, pending queue and admin audit logs.',
    },
    users: {
      title: zh ? '用户与账号管理' : 'User Management',
      desc: zh ? '创建与管理本地账号、管理员权限、会话吊销及用户云电脑。' : 'Manage tenant users, admin roles, sessions and user machines.',
    },
    apps: {
      title: zh ? '应用与 MCP 目录' : 'App & MCP Catalog',
      desc: zh ? '维护平台预置 MCP / OAuth 外部应用目录。' : 'Manage built-in and custom MCP / OAuth catalog apps.',
    },
    bots: {
      title: zh ? '同事模板与市场' : 'Teammate Templates',
      desc: zh ? '配置、启停与批量导入内置 AI 同事岗位模板。' : 'Configure, toggle and batch-import AI teammate templates.',
    },
    skills: {
      title: zh ? '公共技能库' : 'Public Skills',
      desc: zh ? '管理全组织共享的公共 SOP 技能文档。' : 'Manage organization-wide shared skills.',
    },
  };

  const isEmbeddedLegacyTab = section === 'users' || section === 'apps' || section === 'bots' || section === 'skills';

  // Gate: not connected or not admin
  if (!connected) {
    return (
      <div data-slot="admin-console-page" className="flex h-full w-full flex-col items-center justify-center bg-background p-6 text-foreground">
        <WindowControls floating />
        <div className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
              <Shield className="size-5" />
            </div>
            <h1 className="m-0 text-base font-semibold">{zh ? 'VBot 管理后台' : 'VBot Admin Console'}</h1>
            <p className="m-0 text-xs text-muted-foreground">
              {zh ? '请登录平台管理员账号以访问 controld 管理后台。' : 'Sign in with a platform administrator account.'}
            </p>
          </div>

          {!isDesktopHost && localLoginEnabled && (
            <form onSubmit={(e) => void handleLocalAdminLogin(e)} className="space-y-3">
              {loginErr && (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {loginErr}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-xs text-muted-foreground">{zh ? '管理员账号' : 'Username'}</label>
                <Input
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  disabled={loginBusy}
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-muted-foreground">{zh ? '密码' : 'Password'}</label>
                <Input
                  type="password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={loginBusy}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loginBusy}>
                {loginBusy ? (zh ? '登录中…' : 'Signing in…') : (zh ? '账号密码登录' : 'Sign in with password')}
              </Button>
            </form>
          )}

          {(isDesktopHost || ssoAvailable) && (
            <div className="space-y-2">
              {!isDesktopHost && localLoginEnabled && (
                <div className="flex items-center gap-2 text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  <span>{zh ? '或' : 'OR'}</span>
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <Button
                type="button"
                variant={isDesktopHost ? 'default' : 'outline'}
                className="w-full"
                onClick={onOpenConnect}
              >
                {isDesktopHost
                  ? (zh ? '打开桌面连接设置' : 'Open connection settings')
                  : devLoginEnabled
                    ? (zh ? '一键开发管理员登录 (Dev SSO)' : 'Developer SSO sign-in')
                    : `${providerName || 'Enterprise SSO'} ${zh ? '登录' : 'Sign in'}`}
              </Button>
            </div>
          )}

          <div className="pt-1 text-center">
            <Button type="button" variant="ghost" size="sm" onClick={onExitAdmin}>
              <ArrowLeft className="size-3.5" />{zh ? '返回工作台' : 'Back to workspace'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div data-slot="admin-console-page" className="flex h-full w-full flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
        <WindowControls floating />
        <ShieldAlert className="size-10 text-warning" />
        <div className="space-y-1">
          <h1 className="m-0 text-lg font-semibold">{zh ? '无管理员权限' : 'Administrator access required'}</h1>
          <p className="m-0 text-sm text-muted-foreground">
            {zh ? '当前登录账号不是平台管理员，无法访问 /admin 控制台。' : 'Your account does not have platform administrator permissions.'}
          </p>
        </div>
        <Button variant="outline" onClick={onExitAdmin}>
          <ArrowLeft className="size-4" />{zh ? '返回工作台' : 'Back to workspace'}
        </Button>
      </div>
    );
  }

  const rt = systemStatus?.runtime ?? settingsData?.runtime;
  const metrics = systemStatus?.metrics;
  const hubStatus = overview?.hub_status ?? rt?.hub_status;

  return (
    <div data-slot="admin-console-page" className="flex h-full w-full overflow-hidden bg-background text-foreground">
      {/* Left Admin Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-card/40">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <Shield className="size-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{zh ? 'VBot 管理后台' : 'VBot Admin'}</div>
            <div className="truncate font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">controld · {rt?.single_org_id || overview?.self_org_id || 'default'}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label={zh ? '管理后台导航' : 'Admin navigation'}>
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              <div className="px-2.5 pb-1 text-[length:calc(11px*var(--vc-font-scale,1))] font-medium tracking-wide text-muted-foreground uppercase">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setMsg(null);
                      setErr(null);
                      onSelectSection(item.id);
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[length:calc(13px*var(--vc-font-scale,1))] transition-colors',
                      active
                        ? 'bg-primary/12 font-medium text-primary'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.badge !== undefined && (
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <Button type="button" variant="outline" size="sm" className="w-full justify-start" onClick={onExitAdmin}>
            <ArrowLeft className="size-4" />
            {zh ? '返回对话工作台' : 'Back to workspace'}
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <WindowControls />
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
          <div className="min-w-0">
            <h1 className="m-0 truncate text-[length:calc(15px*var(--vc-font-scale,1))] font-semibold">{sectionMeta[section].title}</h1>
            <p className="m-0 truncate text-xs text-muted-foreground">{sectionMeta[section].desc}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
              <i className="size-2 rounded-full bg-success" aria-hidden />
              {zh ? '服务在线' : 'Online'}
              {rt ? ` · ${formatUptime(rt.uptime_sec, zh)}` : ''}
            </span>
            <Button type="button" variant="outline" size="sm" disabled={loading || busy} onClick={() => void loadAll()}>
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              {zh ? '刷新' : 'Refresh'}
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={zh ? '切换主题' : 'Toggle theme'} onClick={onToggleTheme}>
              <SunMoon className="size-4" />
            </Button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-6xl space-y-5">
            {msg && (
              <div role="status" className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
                <Check className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">{msg}</span>
              </div>
            )}
            {err && (
              <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
                {err}
              </div>
            )}

            {/* 1. OVERVIEW */}
            {section === 'overview' && (
              <div className="space-y-5">
                {/* 指标、运行态与排行都来自系统状态接口；该接口失败时整体替换为分区提示，避免展示误导性的 0 值 */}
                <SectionLoadNotice error={loadErrors.overview} zh={zh} />
                <SectionLoadNotice error={loadErrors.system} zh={zh} />
                {systemStatus && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{zh ? '组织用户' : 'Users'}</span>
                      <Users className="size-4" />
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold">{metrics?.total_users ?? 0}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {zh
                        ? `管理员 ${metrics?.admin_users ?? 0} · 停用 ${metrics?.disabled_users ?? 0}`
                        : `${metrics?.admin_users ?? 0} admins · ${metrics?.disabled_users ?? 0} disabled`}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{zh ? '同事与活跃会话' : 'Teammates & Sessions'}</span>
                      <Bot className="size-4" />
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold">{metrics?.total_bots ?? 0}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {zh
                        ? `活跃会话 ${metrics?.active_sessions ?? 0} / ${metrics?.total_sessions ?? 0} · 待办 ${metrics?.pending_actions ?? 0}`
                        : `${metrics?.active_sessions ?? 0}/${metrics?.total_sessions ?? 0} active · ${metrics?.pending_actions ?? 0} pending`}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{zh ? '在线算力池' : 'Online Runners'}</span>
                      <Server className="size-4" />
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold">{metrics?.online_runners ?? 0}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {zh
                        ? `云电脑 ${metrics?.online_cloud_vms ?? 0} · 桌面端 ${metrics?.online_desktops ?? 0} · 运行任务 ${metrics?.running_tasks ?? 0}`
                        : `${metrics?.online_cloud_vms ?? 0} cloud · ${metrics?.online_desktops ?? 0} desktop · ${metrics?.running_tasks ?? 0} tasks`}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{zh ? '全组织 Token 用量' : 'Org Token Usage'}</span>
                      <Cpu className="size-4" />
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold">{formatTokens(metrics?.today_tokens ?? 0)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {zh
                        ? `今日 ${metrics?.today_turns ?? 0} 轮 · 近 7 天 ${formatTokens(metrics?.tokens_7d ?? 0)}`
                        : `${metrics?.today_turns ?? 0} turns today · 7d ${formatTokens(metrics?.tokens_7d ?? 0)}`}
                    </div>
                  </div>
                </div>}

                {/* Service Health & Runtime Grid */}
                {rt && (
                  <section className="rounded-xl border border-border bg-card p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h2 className="m-0 text-sm font-semibold">{zh ? 'controld 服务运行态' : 'controld Runtime'}</h2>
                      <span className="font-mono text-xs text-muted-foreground">
                        {zh ? '启动于 ' : 'Started '} {formatTime(rt.started_at_ms)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-muted-foreground"><Database className="size-3.5" />{zh ? '数据库引擎' : 'Database'}</span>
                        <span className="font-mono font-medium uppercase">{rt.db_driver}</span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="text-muted-foreground">{zh ? 'Redis 集群总线' : 'Redis Bus'}</span>
                        <span className={rt.redis_enabled ? 'font-medium text-success' : 'text-muted-foreground'}>
                          {rt.redis_enabled ? (zh ? '已启用' : 'Enabled') : (zh ? '单机内存模式' : 'In-memory')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="text-muted-foreground">{zh ? '沙箱驱动' : 'Sandbox Driver'}</span>
                        <span className="font-mono font-medium">{rt.sandbox_driver}</span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="text-muted-foreground">{zh ? '平台 LLM' : 'Platform LLM'}</span>
                        <span className="max-w-[55%] truncate font-mono font-medium" title={rt.default_model || rt.provider_kind}>
                          {rt.provider_kind || '—'} · {rt.default_model || 'default'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="text-muted-foreground">{zh ? '企业 SSO / Dev SSO' : 'Auth / SSO'}</span>
                        <span className="font-medium">
                          {rt.oidc_enabled
                            ? (rt.oidc_provider_name || 'OIDC')
                            : rt.dev_sso
                              ? 'Dev SSO'
                              : (zh ? '本地账号' : 'Local')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-muted-foreground"><Globe className="size-3.5" />{zh ? 'WebSearch / 私网 MCP' : 'WebSearch / Private MCP'}</span>
                        <span className="font-medium">
                          {rt.websearch_enabled ? 'ON' : 'OFF'} / {rt.allow_private_mcp ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    </div>
                  </section>
                )}

                {/* Hub 同步状态取自契约的 overview.hub_status，不依赖暂不支持的系统状态接口 */}
                {hubStatus?.configured && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-foreground">{zh ? '外部 VBot Hub：' : 'External Hub: '}</span>
                      <span className="font-mono text-muted-foreground">{hubStatus.hub_dir || rt?.hub_dir}</span>
                      {hubStatus.last_error && (
                        <span className="ml-2 text-destructive">{hubStatus.last_error}</span>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await adminApi.syncAdminHub(controller.api);
                          onTemplatesChanged?.();
                          return zh ? '已完成外部 VBot Hub 同步' : 'External hub synced';
                        })
                      }
                    >
                      <RefreshCw className="size-3.5" />{zh ? '立即同步 Hub' : 'Sync Hub'}
                    </Button>
                  </div>
                )}

                {/* Top Users by 7d Tokens */}
                {systemStatus && <section className="rounded-xl border border-border bg-card p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="m-0 text-sm font-semibold">{zh ? '近 7 天用户 Token 消耗排行' : 'Top Users (7-Day Tokens)'}</h2>
                    <span className="text-xs text-muted-foreground">
                      {zh ? `活跃定时任务 ${metrics?.enabled_schedules ?? 0} 个` : `${metrics?.enabled_schedules ?? 0} active schedules`}
                    </span>
                  </div>
                  {(systemStatus?.top_users ?? []).length === 0 ? (
                    <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '近 7 天暂无 Token 消耗记录。' : 'No token usage in the past 7 days.'}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">{zh ? '用户' : 'User'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '同事数' : 'Bots'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '今日 Token' : 'Today'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '7 日 Token' : '7d Tokens'}</th>
                            <th className="py-2 font-medium">{zh ? '7 日回合' : '7d Turns'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {systemStatus!.top_users.map((u) => (
                            <tr key={u.user_id} className="border-b border-border/60 last:border-0">
                              <td className="py-2.5 pr-3 font-mono font-medium">{u.user_id}</td>
                              <td className="py-2.5 pr-3 font-mono">{u.bot_count}</td>
                              <td className="py-2.5 pr-3 font-mono">{formatTokens(u.today_tokens)}</td>
                              <td className="py-2.5 pr-3 font-mono font-medium">{formatTokens(u.tokens_7d)}</td>
                              <td className="py-2.5 font-mono">{u.turns_7d}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>}
              </div>
            )}

            {/* 2. MACHINES & RUNNERS */}
            {section === 'machines' && (
              <div className="space-y-5">
                <SectionLoadNotice error={loadErrors.machines} zh={zh} />
                {machinesData && <>
                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="m-0 text-sm font-semibold">{zh ? '持久云电脑池 (cloud_sandboxes)' : 'Cloud Sandbox Pool'}</h2>
                      <p className="m-0 mt-0.5 text-xs text-muted-foreground">
                        {zh ? `当前沙箱驱动：${machinesData?.driver || rt?.sandbox_driver || 'none'}` : `Driver: ${machinesData?.driver || rt?.sandbox_driver || 'none'}`}
                      </p>
                    </div>
                    <div className="relative w-64">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={machineQuery}
                        onChange={(e) => setMachineQuery(e.target.value)}
                        placeholder={zh ? '搜索用户 / Sandbox ID / 状态' : 'Search user, sandbox ID, status'}
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                  </div>

                  {filteredMachines.length === 0 ? (
                    <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '暂无云电脑实例记录。' : 'No cloud sandboxes found.'}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">Sandbox ID</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '所属用户' : 'Owner'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '驱动' : 'Driver'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '状态' : 'Status'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '最近活跃' : 'Last Active'}</th>
                            <th className="py-2 text-right font-medium">{zh ? '操作' : 'Actions'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredMachines.map((m) => (
                            <tr key={m.sandbox_id} className="border-b border-border/60 last:border-0">
                              <td className="py-2.5 pr-3">
                                <div className="font-mono font-medium">{m.sandbox_id}</div>
                                <div className="max-w-xs truncate font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground" title={m.workspace_dir}>
                                  {m.workspace_dir}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-mono">{m.owner_user_id}</td>
                              <td className="py-2.5 pr-3 font-mono text-muted-foreground">{m.driver}</td>
                              <td className="py-2.5 pr-3">
                                <span className="inline-flex items-center gap-1.5">
                                  <i className={cn('size-2 rounded-full', m.online ? 'bg-success' : m.status === 'ready' ? 'bg-warning' : 'bg-muted-foreground/40')} aria-hidden />
                                  <span className="font-medium">{m.status}</span>
                                  {m.online && <span className="text-[length:calc(11px*var(--vc-font-scale,1))] text-success">({zh ? '在线' : 'online'})</span>}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 text-muted-foreground">{formatTime(m.last_active_ms)}</td>
                              <td className="py-2.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => controlMachine(m, 'start')}>
                                    <Play className="size-3" />{zh ? '唤醒' : 'Wake'}
                                  </Button>
                                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy || m.status === 'stopped'} onClick={() => controlMachine(m, 'stop')}>
                                    <Pause className="size-3" />{zh ? '休眠' : 'Stop'}
                                  </Button>
                                  {/* 契约的云电脑控制只有 start / stop，销毁暂不支持 */}
                                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive hover:text-destructive" disabled title={unsupportedHint(zh)}>
                                    <Trash2 className="size-3" />{zh ? '销毁' : 'Destroy'}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <h2 className="m-0 text-sm font-semibold">
                    {zh ? `实时在线 Runner (${machinesData?.runners.length ?? 0})` : `Online Runners (${machinesData?.runners.length ?? 0})`}
                  </h2>
                  {(machinesData?.runners ?? []).length === 0 ? (
                    <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '当前无在线 Runner 连接。' : 'No online runners connected.'}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">Runner ID</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '所属用户' : 'Owner'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '类型' : 'Type'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '主机 / 系统' : 'Host / OS'}</th>
                            <th className="py-2 pr-3 font-medium">{zh ? '版本' : 'Version'}</th>
                            <th className="py-2 font-medium">{zh ? '最近心跳' : 'Last Seen'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {machinesData!.runners.map((r) => {
                            const isVM = r.mode === 'vm' || r.mode === 'cloud' || r.sandboxed;
                            return (
                              <tr key={r.runner_id} className="border-b border-border/60 last:border-0">
                                <td className="max-w-xs truncate py-2.5 pr-3 font-mono" title={r.runner_id}>{r.runner_id}</td>
                                <td className="py-2.5 pr-3 font-mono">{r.owner_user_id}</td>
                                <td className="py-2.5 pr-3">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[length:calc(11px*var(--vc-font-scale,1))]">
                                    {isVM ? <Server className="size-3" /> : <Laptop className="size-3" />}
                                    {isVM ? (zh ? '云电脑' : 'Cloud VM') : (zh ? '桌面端' : 'Desktop')}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-3 text-muted-foreground">
                                  {[r.hostname, [r.os, r.arch].filter(Boolean).join('/')].filter(Boolean).join(' · ') || '—'}
                                </td>
                                <td className="py-2.5 pr-3 font-mono text-muted-foreground">{r.runner_version || '—'}</td>
                                <td className="py-2.5 text-muted-foreground">{formatTime(r.last_seen_ms)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
                </>}
              </div>
            )}

            {/* 3. PLATFORM SETTINGS & QUOTAS */}
            {section === 'settings' && (
              <div className="space-y-5">
              <SectionLoadNotice error={loadErrors.settings} zh={zh} />
              {settingsData && <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <form onSubmit={saveSettings} className="space-y-4 rounded-xl border border-border bg-card p-5">
                  <div>
                    <h2 className="m-0 text-sm font-semibold">{zh ? '限流配额与安全策略（动态生效）' : 'Live Quotas & Security Policy'}</h2>
                    <p className="m-0 mt-1 text-xs text-muted-foreground">
                      {zh ? '修改后持久化到数据库并立即生效，无需重启 controld。' : 'Persisted to SQL and applied immediately without restarting controld.'}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-foreground">{zh ? '单组织每分钟 Token 上限 (TPM)' : 'Org Tokens per Minute (TPM)'}</span>
                      <Input type="number" min={1000} step={1000} value={orgTPM} disabled={busy} onChange={(e) => setOrgTPM(e.target.value)} className="font-mono text-xs" />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-foreground">{zh ? '单用户每分钟 Token 上限 (TPM)' : 'User Tokens per Minute (TPM)'}</span>
                      <Input type="number" min={1000} step={1000} value={userTPM} disabled={busy} onChange={(e) => setUserTPM(e.target.value)} className="font-mono text-xs" />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-foreground">{zh ? '单用户最大并发执行回合数' : 'Max Concurrent Turns per User'}</span>
                      <Input type="number" min={1} max={100} step={1} value={maxTurns} disabled={busy} onChange={(e) => setMaxTurns(e.target.value)} className="font-mono text-xs" />
                    </label>

                    <div className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-background p-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-medium text-foreground">{zh ? '允许私网 / 内网 MCP 与代码托管地址' : 'Allow private/internal MCP endpoints'}</div>
                        <p className="m-0 text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
                          {zh ? '内网私有部署对接自建 Gitea / Plane / MCP 时开启；公网环境建议关闭以防 SSRF。' : 'Enable only for trusted private networks hosting internal Gitea/Plane/MCP servers.'}
                        </p>
                      </div>
                      <SwitchControl
                        checked={allowPrivateMCP}
                        disabled={busy}
                        slot="admin-allow-private-mcp"
                        label={zh ? '允许私网 MCP' : 'Allow private MCP'}
                        onToggle={() => setAllowPrivateMCP((v) => !v)}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
                      {settingsData?.quotas.updated_by
                        ? (zh
                          ? `上次由 ${settingsData.quotas.updated_by} 修改于 ${formatTime(settingsData.quotas.updated_at_ms)}`
                          : `Updated by ${settingsData.quotas.updated_by} at ${formatTime(settingsData.quotas.updated_at_ms)}`)
                        : (zh ? '当前使用启动参数默认值' : 'Using startup defaults')}
                    </span>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={busy || !SETTINGS_SAVE_SUPPORTED}
                      title={SETTINGS_SAVE_SUPPORTED ? undefined : unsupportedHint(zh)}
                    >
                      <Check className="size-3.5" />{zh ? '保存并立即生效' : 'Save & apply'}
                    </Button>
                  </div>
                </form>

                {/* Read-only Runtime Config */}
                <section className="space-y-4 rounded-xl border border-border bg-card p-5">
                  <div>
                    <h2 className="m-0 text-sm font-semibold">{zh ? '当前启动配置（只读）' : 'Startup Configuration (Read-only)'}</h2>
                    <p className="m-0 mt-1 text-xs text-muted-foreground">
                      {zh ? '以下参数由环境变量或启动命令行决定。' : 'Configured via CLI flags or environment variables.'}
                    </p>
                  </div>
                  {rt && (
                    <dl className="m-0 space-y-2.5 text-xs">
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '单组织 ID' : 'Single Org ID'}</dt>
                        <dd className="m-0 font-mono">{rt.single_org_id || 'default'}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '平台 LLM 提供商' : 'LLM Provider'}</dt>
                        <dd className="m-0 font-mono">{rt.provider_kind || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">LLM Base URL</dt>
                        <dd className="m-0 max-w-[60%] truncate font-mono" title={rt.llm_base_url}>{rt.llm_base_url || 'default'}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '默认主模型' : 'Default Model'}</dt>
                        <dd className="m-0 font-mono">{rt.default_model || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '平台模型目录' : 'Model Catalog'}</dt>
                        <dd className="m-0 max-w-[60%] text-right font-mono">{rt.catalog_models.length ? rt.catalog_models.join(', ') : '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '身份认证方式' : 'Authentication'}</dt>
                        <dd className="m-0">
                          {rt.oidc_enabled ? `OIDC (${rt.oidc_provider_name || 'Enterprise IAM'})` : (zh ? '本地账号' : 'Local accounts')}
                          {rt.dev_sso ? ' + Dev SSO' : ''}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                        <dt className="text-muted-foreground">{zh ? '沙箱驱动与回收 TTL' : 'Sandbox Driver & TTL'}</dt>
                        <dd className="m-0 font-mono">
                          {rt.sandbox_driver} · {rt.sandbox_idle_ttl_sec > 0 ? `${Math.round(rt.sandbox_idle_ttl_sec / 60)}m` : '—'} · max {rt.max_sandboxes_per_user}/user
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">{zh ? 'Web 托管 / WebSearch' : 'Web Hosting / WebSearch'}</dt>
                        <dd className="m-0">
                          {rt.web_hosted ? (zh ? '已开启' : 'Hosted') : (zh ? '未开启' : 'Off')} · {rt.websearch_enabled ? 'WebSearch ON' : 'WebSearch OFF'}
                        </dd>
                      </div>
                    </dl>
                  )}
                </section>
              </div>}
              </div>
            )}

            {/* 4. OPERATIONS & AUDIT */}
            {section === 'operations' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
                  {(
                    [
                      ['schedules', zh ? `全局定时任务 (${opsData?.schedules.length ?? 0})` : `Schedules (${opsData?.schedules.length ?? 0})`, CalendarClock],
                      ['tasks', zh ? `后台任务 (${opsData?.tasks.length ?? 0})` : `Tasks (${opsData?.tasks.length ?? 0})`, Activity],
                      ['pending', zh ? `待处理队列 (${opsData?.pending_actions.length ?? 0})` : `Pending (${opsData?.pending_actions.length ?? 0})`, Inbox],
                      ['audit', zh ? `管理员审计日志 (${auditLogs.length})` : `Audit Logs (${auditLogs.length})`, ClipboardList],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setOpsTab(id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                        opsTab === id
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/60 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {/* 审计日志与其余三个页签来自不同接口，按当前页签展示对应的加载结果 */}
                <SectionLoadNotice error={opsTab === 'audit' ? loadErrors.audit : loadErrors.operations} zh={zh} />

                {opsTab === 'schedules' && opsData && (
                  <section className="rounded-xl border border-border bg-card p-4">
                    {(opsData?.schedules ?? []).length === 0 ? (
                      <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '全组织暂无定时任务。' : 'No schedules found.'}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              <th className="py-2 pr-3 font-medium">{zh ? '任务名' : 'Name'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '同事 / 用户' : 'Bot / User'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '周期' : 'Cadence'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '状态' : 'Status'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '下次执行' : 'Next Run'}</th>
                              <th className="py-2 font-medium">{zh ? '最近状态' : 'Last Status'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {opsData!.schedules.map((sc) => (
                              <tr key={sc.schedule_id} className="border-b border-border/60 last:border-0">
                                <td className="py-2.5 pr-3 font-medium">{sc.name}</td>
                                <td className="py-2.5 pr-3 text-muted-foreground">
                                  {sc.bot_name || sc.bot_id} · <span className="font-mono">{sc.user_id}</span>
                                </td>
                                <td className="py-2.5 pr-3 font-mono">
                                  {sc.cron_expr || (sc.interval_minutes ? `${sc.interval_minutes}m` : 'once')}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <span className={sc.enabled ? 'text-success' : 'text-muted-foreground'}>
                                    {sc.enabled ? (zh ? '已启用' : 'Active') : (zh ? '已停用' : 'Inactive')}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-3 text-muted-foreground">{sc.enabled ? formatTime(sc.next_run_ms) : '—'}</td>
                                <td className="py-2.5 text-muted-foreground">{sc.last_status || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}

                {opsTab === 'tasks' && opsData && (
                  <section className="rounded-xl border border-border bg-card p-4">
                    {(opsData?.tasks ?? []).length === 0 ? (
                      <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '暂无后台任务记录。' : 'No background tasks.'}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              <th className="py-2 pr-3 font-medium">{zh ? '任务' : 'Task'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '类型' : 'Kind'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '同事 / 用户' : 'Bot / User'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '状态' : 'Status'}</th>
                              <th className="py-2 font-medium">{zh ? '开始时间' : 'Started'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {opsData!.tasks.map((t) => (
                              <tr key={t.handle} className="border-b border-border/60 last:border-0">
                                <td className="max-w-sm truncate py-2.5 pr-3 font-medium" title={t.title}>{t.title || t.handle}</td>
                                <td className="py-2.5 pr-3 font-mono text-muted-foreground">{t.kind}</td>
                                <td className="py-2.5 pr-3 text-muted-foreground">
                                  {t.bot_name || '—'} · <span className="font-mono">{t.user_id}</span>
                                </td>
                                <td className="py-2.5 pr-3 font-mono">{t.status}</td>
                                <td className="py-2.5 text-muted-foreground">{formatTime(t.started_at_ms)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}

                {opsTab === 'pending' && opsData && (
                  <section className="rounded-xl border border-border bg-card p-4">
                    {(opsData?.pending_actions ?? []).length === 0 ? (
                      <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '当前无待处理审批或提问。' : 'No pending actions across org.'}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              <th className="py-2 pr-3 font-medium">{zh ? '类型' : 'Kind'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '工具 / 摘要' : 'Tool / Summary'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '同事 / 用户' : 'Bot / User'}</th>
                              <th className="py-2 font-medium">{zh ? '创建时间' : 'Created'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {opsData!.pending_actions.map((a) => (
                              <tr key={a.action_id} className="border-b border-border/60 last:border-0">
                                <td className="py-2.5 pr-3 font-mono">{a.kind}</td>
                                <td className="max-w-md py-2.5 pr-3">
                                  <div className="font-mono font-medium">{a.tool_name}</div>
                                  {a.reason && <div className="truncate text-muted-foreground">{a.reason}</div>}
                                </td>
                                <td className="py-2.5 pr-3 text-muted-foreground">
                                  {a.bot_name || '—'} · <span className="font-mono">{a.user_id}</span>
                                </td>
                                <td className="py-2.5 text-muted-foreground">{formatTime(a.created_at_ms)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}

                {opsTab === 'audit' && loadErrors.audit === undefined && (
                  <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="m-0 text-sm font-semibold">{zh ? '管理员操作审计记录' : 'Admin Audit Trail'}</h2>
                      <div className="relative w-64">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={auditActionFilter}
                          onChange={(e) => setAuditActionFilter(e.target.value)}
                          placeholder={zh ? '筛选动作 / 操作人 / 目标' : 'Filter action, actor, target'}
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    </div>
                    {filteredAuditLogs.length === 0 ? (
                      <p className="m-0 py-6 text-center text-xs text-muted-foreground">{zh ? '暂无审计日志。' : 'No audit logs yet.'}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              <th className="py-2 pr-3 font-medium">{zh ? '时间' : 'Time'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '管理员' : 'Actor'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '操作' : 'Action'}</th>
                              <th className="py-2 pr-3 font-medium">{zh ? '目标' : 'Target'}</th>
                              <th className="py-2 font-medium">{zh ? '详情' : 'Detail'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredAuditLogs.map((l) => (
                              <tr key={l.id} className="border-b border-border/60 last:border-0">
                                <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{formatTime(l.created_at_ms)}</td>
                                <td className="py-2.5 pr-3 font-mono">{l.actor_user_id}</td>
                                <td className="py-2.5 pr-3 font-mono font-medium">{l.action}</td>
                                <td className="py-2.5 pr-3 font-mono text-muted-foreground">
                                  {[l.target_type, l.target_id].filter(Boolean).join(': ') || '—'}
                                </td>
                                <td className="max-w-sm truncate py-2.5 font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground" title={JSON.stringify(l.detail)}>
                                  {l.detail && Object.keys(l.detail).length > 0 ? JSON.stringify(l.detail) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}

            {/* 5-8. EXISTING TENANT & RESOURCE MODULES IN FULL-SCREEN CANVAS */}
            {isEmbeddedLegacyTab && <SectionLoadNotice error={loadErrors.overview} zh={zh} />}
            {isEmbeddedLegacyTab && overview && (
              <AdminConsoleSection
                controller={controller}
                adminData={overview}
                busy={busy}
                setBusy={setBusy}
                setMsg={setMsg}
                setErr={setErr}
                onReload={loadAll}
                onTemplatesChanged={onTemplatesChanged}
                controlledSection={section}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
