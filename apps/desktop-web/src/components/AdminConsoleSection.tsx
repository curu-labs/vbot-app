import { ConfirmAction } from './ConfirmAction';
import { useMemo, useRef, useState } from 'react';
import {
  Bot,
  FolderUp,
  Pencil,
  Plug,
  Plus,
  Power,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { BotAvatar } from './BotAvatar.tsx';
import { hubVersionLabel } from './AdminHubCard.tsx';
import { Button } from '@vbot/ui/components/button';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { toHttpOrigin } from '../api/client.ts';
import { adminApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import type {
  BotSkillItem,
  BotSpecPackageInfo,
  BotSpecSkillDef,
  CatalogAppItem,
  MarketTemplateItem,
} from '../botClient.ts';

type AdminOverview = components['schemas']['AdminOverviewResponse'];
type AdminUser = components['schemas']['AdminUserSummary'];

export type AdminTab = 'users' | 'apps' | 'bots' | 'skills';

interface AdminConsoleSectionProps {
  controller: CloudBotBridgeController;
  adminData: AdminOverview;
  busy: boolean;
  setBusy: (v: boolean) => void;
  setMsg: (msg: string | null) => void;
  setErr: (err: string | null) => void;
  onReload: () => Promise<void>;
  onTemplatesChanged?: () => void;
  /** When controlled by the full-screen /admin sidebar, hide the internal 4-tab bar. */
  controlledSection?: AdminTab;
}

/** 目录应用的服务协议，取自契约（内置 mcp_http / coder；其余类型由目录自己声明 plugin）。 */
type CatalogAppKind = components['schemas']['SaveCatalogAppInput']['kind'];
type SaveCatalogAppBody = components['schemas']['SaveCatalogAppInput'];

interface AppEditorDraft {
  isNew: boolean;
  app_id: string;
  slug: string;
  title: string;
  description: string;
  kind: CatalogAppKind;
  endpoint_url: string;
  auth_type: 'none' | 'token' | 'oauth';
  headers_text: string;
  token_header: string;
  token_prefix: string;
  token_hint: string;
  oauth_authorize_url: string;
  oauth_token_url: string;
  oauth_token_body: 'form' | 'json';
  oauth_scopes: string;
  oauth_client_id: string;
  oauth_client_secret: string;
  has_client_secret: boolean;
  enabled: boolean;
  /** 插件声明和平台约定的 JSON 文本；留空表示沿用原值（新建时为空）。 */
  plugin_text: string;
  connection_text: string;
  /** 逗号分隔的能力列表，如 code_host。 */
  provides_text: string;
  provider: string;
  family: string;
}

interface BotTemplateEditorDraft {
  isNew: boolean;
  template_id: string;
  name: string;
  avatar: string;
  role: string;
  tagline: string;
  default_primary: boolean;
  getting_started: string;
  instructions: string;
  tools_text: string;
  require_rules_text: string;
  skills: BotSpecSkillDef[];
  memories: string[];
  enabled: boolean;
  base_package?: BotSpecPackageInfo;
}

const AUTH_LABELS: Record<string, [string, string]> = {
  none: ['无需认证', 'No authentication'],
  token: ['手填 Token', 'Manual token'],
  oauth: ['OAuth 登录授权', 'OAuth authorization'],
};

/** 用户列表和提示里优先显示登录用户名，没有时退回内部 user_id。 */
function userDisplay(u: { user_id: string; username?: string }): string {
  return u.username || u.user_id;
}

function isHubSource(src?: string): boolean {
  if (!src) return false;
  return src === 'hub' || src === 'seed' || src.startsWith('hub:') || src.startsWith('seed:');
}

function buildSkillMarkdown(sk: BotSkillItem): string {
  return `---\nname: ${sk.name}\ndescription: ${sk.description}\n---\n\n${sk.body ?? ''}`.trimEnd() + '\n';
}

function normalizeUploadedSkillMarkdown(filename: string, rawText: string): {
  text?: string;
  name?: string;
  description?: string;
  body?: string;
} {
  const trimmed = rawText.replace(/^\ufeff/, '');
  if (/^\s*---\r?\n/.test(trimmed)) {
    return { text: trimmed };
  }
  const slug =
    filename
      .replace(/\.(md|markdown)$/i, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-skill';
  const firstLine =
    trimmed
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').trim())
      .find(Boolean) || slug;
  return {
    name: slug,
    description: firstLine.slice(0, 160),
    body: trimmed.trim(),
  };
}

export function AdminConsoleSection({
  controller,
  adminData,
  busy,
  setBusy,
  setMsg,
  setErr,
  onReload,
  onTemplatesChanged,
  controlledSection,
}: AdminConsoleSectionProps) {
  const zh = useI18n().language.startsWith('zh');
  const [confirmation, setConfirmation] = useState<{ description: string; remove: () => void } | null>(null);
  const [localSection, setSection] = useState<AdminTab>('users');
  const section = controlledSection ?? localSection;

  // Users state
  const [userQuery, setUserQuery] = useState('');
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [resetPassTarget, setResetPassTarget] = useState<AdminUser | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');

  // Apps state
  const [appDraft, setAppDraft] = useState<AppEditorDraft | null>(null);

  // Bots / Market state
  const [botDraft, setBotDraft] = useState<BotTemplateEditorDraft | null>(null);
  const [botBatchReport, setBotBatchReport] = useState<{
    imported: number;
    failed: Array<{ file: string; error: string }>;
  } | null>(null);
  const botFileInputRef = useRef<HTMLInputElement>(null);
  const botDirInputRef = useRef<HTMLInputElement>(null);

  // Public skills state
  const [skillQuery, setSkillQuery] = useState('');
  const [skillDragOver, setSkillDragOver] = useState(false);
  const [editingSkill, setEditingSkill] = useState<{
    skill: BotSkillItem | null;
    markdown: string;
  } | null>(null);
  const [skillBatchReport, setSkillBatchReport] = useState<{
    ok: number;
    failed: Array<{ file: string; error: string }>;
  } | null>(null);
  const skillFileInputRef = useRef<HTMLInputElement>(null);
  const skillEditorFileRef = useRef<HTMLInputElement>(null);

  const serverHttpOrigin = useMemo(() => {
    return toHttpOrigin(controller.getSnapshot().config.serverUrl.trim() || 'http://127.0.0.1:8787');
  }, [controller]);

  const runAdminAction = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const notice = await fn();
      await onReload();
      if (notice) setMsg(notice);
    } catch (e) {
      setErr(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return adminData.users;
    return adminData.users.filter(
      (u) =>
        u.user_id.toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        (u.display_name ?? '').toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.default_model ?? '').toLowerCase().includes(q),
    );
  }, [adminData.users, userQuery]);

  const filteredSkills = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    if (!q) return adminData.public_skills;
    return adminData.public_skills.filter(
      (sk) =>
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q),
    );
  }, [adminData.public_skills, skillQuery]);

  const openNewAppEditor = () => {
    setAppDraft({
      isNew: true,
      app_id: '',
      slug: '',
      title: '',
      description: '',
      kind: 'mcp_http',
      endpoint_url: '',
      auth_type: 'token',
      headers_text: '{}',
      token_header: 'Authorization',
      token_prefix: 'Bearer ',
      token_hint: '',
      oauth_authorize_url: '',
      oauth_token_url: '',
      oauth_token_body: 'form',
      oauth_scopes: '',
      oauth_client_id: '',
      oauth_client_secret: '',
      has_client_secret: false,
      enabled: true,
      plugin_text: '',
      connection_text: '',
      provides_text: '',
      provider: '',
      family: '',
    });
  };

  const openEditAppEditor = (app: CatalogAppItem) => {
    const authType =
      app.auth_type === 'none' || app.auth_type === 'oauth' ? app.auth_type : 'token';
    setAppDraft({
      isNew: false,
      app_id: app.app_id,
      slug: app.slug,
      title: app.title,
      description: app.description || '',
      kind: app.kind || 'mcp_http',
      endpoint_url: app.endpoint_url || '',
      auth_type: authType,
      headers_text: JSON.stringify(app.headers ?? {}, null, 2),
      token_header: app.token_header || 'Authorization',
      token_prefix: app.token_prefix ?? 'Bearer ',
      token_hint: app.token_hint || '',
      oauth_authorize_url: app.oauth_authorize_url || '',
      oauth_token_url: app.oauth_token_url || '',
      oauth_token_body: app.oauth_token_body === 'json' ? 'json' : 'form',
      oauth_scopes: app.oauth_scopes || '',
      oauth_client_id: app.oauth_client_id || '',
      oauth_client_secret: '',
      has_client_secret: Boolean(app.has_client_secret),
      enabled: app.enabled,
      plugin_text: app.plugin ? JSON.stringify(app.plugin, null, 2) : '',
      connection_text: app.connection ? JSON.stringify(app.connection, null, 2) : '',
      provides_text: (app.provides ?? []).join(', '),
      provider: app.provider || '',
      family: app.family || '',
    });
  };

  const handleSaveApp = async () => {
    if (!appDraft) return;
    let parsedHeaders: Record<string, string> = {};
    if (appDraft.headers_text.trim()) {
      try {
        const obj = JSON.parse(appDraft.headers_text) as unknown;
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
          throw new Error('not an object');
        }
        parsedHeaders = Object.fromEntries(
          Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]),
        );
      } catch {
        setErr(zh ? '固定请求头必须是合法 JSON 对象，例如 {"X-Custom-Header": "value"}' : 'Fixed headers must be a valid JSON object, e.g. {"X-Custom-Header": "value"}');
        return;
      }
    }
    let plugin: SaveCatalogAppBody['plugin'];
    if (appDraft.plugin_text.trim()) {
      try {
        plugin = JSON.parse(appDraft.plugin_text) as SaveCatalogAppBody['plugin'];
      } catch {
        setErr(zh ? '插件声明必须是合法 JSON 对象' : 'Plugin declaration must be valid JSON');
        return;
      }
    }
    let connection: SaveCatalogAppBody['connection'];
    if (appDraft.connection_text.trim()) {
      try {
        connection = JSON.parse(appDraft.connection_text) as SaveCatalogAppBody['connection'];
      } catch {
        setErr(zh ? '平台约定必须是合法 JSON 对象' : 'Connection declaration must be valid JSON');
        return;
      }
    }
    const provides = appDraft.provides_text.split(',').map((v) => v.trim()).filter(Boolean);
    await runAdminAction(async () => {
      await adminApi.saveAdminMcpCatalogItem(controller.api, {
        ...(appDraft.app_id ? { app_id: appDraft.app_id } : {}),
        slug: appDraft.slug.trim(),
        title: appDraft.title.trim() || appDraft.slug.trim(),
        description: appDraft.description.trim(),
        kind: appDraft.kind,
        auth_type: appDraft.auth_type,
        endpoint_url: appDraft.endpoint_url.trim(),
        headers: parsedHeaders,
        token_header: appDraft.token_header.trim() || 'Authorization',
        token_prefix: appDraft.token_prefix,
        token_hint: appDraft.token_hint.trim(),
        oauth_authorize_url: appDraft.oauth_authorize_url.trim(),
        oauth_token_url: appDraft.oauth_token_url.trim(),
        oauth_token_body: appDraft.oauth_token_body,
        oauth_scopes: appDraft.oauth_scopes.trim(),
        oauth_client_id: appDraft.oauth_client_id.trim(),
        ...(appDraft.oauth_client_secret.trim()
          ? { oauth_client_secret: appDraft.oauth_client_secret.trim() }
          : {}),
        enabled: appDraft.enabled,
        ...(plugin ? { plugin } : {}),
        ...(connection ? { connection } : {}),
        provides,
        provider: appDraft.provider.trim(),
        family: appDraft.family.trim(),
      });
      setAppDraft(null);
      return appDraft.isNew
        ? (zh ? '已发布并上架新应用' : 'App published')
        : (zh ? '已保存应用配置' : 'App settings saved');
    });
  };

  const openNewBotEditor = () => {
    setBotDraft({
      isNew: true,
      template_id: '',
      name: '',
      avatar: '🤖',
      role: 'general',
      tagline: '',
      default_primary: false,
      getting_started: '',
      instructions: '',
      tools_text: '',
      require_rules_text: 'git\\s+push\nrm\\s+-rf',
      skills: [],
      memories: [],
      enabled: true,
    });
  };

  const openEditBotEditor = (tpl: MarketTemplateItem) => {
    const pkg = tpl.package;
    setBotDraft({
      isNew: false,
      template_id: tpl.template_id,
      name: tpl.name,
      avatar: tpl.avatar || pkg?.avatar || '🤖',
      role: tpl.role || pkg?.role || 'general',
      tagline: tpl.tagline || pkg?.description || '',
      default_primary: Boolean(pkg?.default_primary),
      getting_started: pkg?.getting_started || '',
      instructions: pkg?.instructions || '',
      tools_text: (pkg?.tools_allowlist ?? []).join(', '),
      require_rules_text: (pkg?.require_rules ?? []).join('\n'),
      skills: (pkg?.skills ?? []).map((s) => ({ ...s })),
      memories: [...(pkg?.memories ?? [])],
      enabled: tpl.enabled,
      base_package: pkg,
    });
  };

  const handleSaveBotTemplate = async () => {
    if (!botDraft) return;
    const cleanName = botDraft.name.trim();
    if (!cleanName || !botDraft.instructions.trim()) {
      setErr(zh ? '请填写 Bot 名称与岗位设定（Instructions）' : 'Enter a bot name and role instructions');
      return;
    }
    const toolsAllowlist = botDraft.tools_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const requireRules = botDraft.require_rules_text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanedSkills = botDraft.skills
      .map((s) => ({
        name: s.name.trim(),
        description: s.description.trim(),
        body: s.body.trim(),
      }))
      .filter((s) => s.name && s.body);
    const cleanedMemories = botDraft.memories.map((m) => m.trim()).filter(Boolean);

    const pkg: BotSpecPackageInfo = {
      format: 'vcoderbot.grok/1',
      name: cleanName,
      avatar: botDraft.avatar.trim() || '🤖',
      role: botDraft.role.trim() || 'general',
      ...(botDraft.default_primary ? { default_primary: true } : {}),
      description: botDraft.tagline.trim() || cleanName,
      instructions: botDraft.instructions.trim(),
      ...(botDraft.getting_started.trim()
        ? { getting_started: botDraft.getting_started.trim() }
        : {}),
      ...(toolsAllowlist.length > 0 ? { tools_allowlist: toolsAllowlist } : {}),
      ...(requireRules.length > 0 ? { require_rules: requireRules } : {}),
      ...(botDraft.base_package?.allow_rules?.length
        ? { allow_rules: botDraft.base_package.allow_rules }
        : {}),
      skills: cleanedSkills,
      routines: botDraft.base_package?.routines ?? [],
      plugins: botDraft.base_package?.plugins ?? [],
      memories: cleanedMemories,
    };

    await runAdminAction(async () => {
      await adminApi.saveAdminMarketTemplate(controller.api, {
        template_id: botDraft.template_id.trim(),
        tagline: botDraft.tagline.trim() || cleanName,
        enabled: botDraft.enabled,
        package: pkg,
      });
      setBotDraft(null);
      onTemplatesChanged?.();
      return botDraft.isNew
        ? (zh ? `已上架内置岗位「${cleanName}」` : `Built-in role "${cleanName}" published`)
        : (zh ? `已更新岗位模板「${cleanName}」` : `Role template "${cleanName}" updated`);
    });
  };

  const handleBatchUploadBots = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []).filter(
      (f) => /\.json$/i.test(f.name) && !f.name.startsWith('.'),
    );
    if (files.length === 0) {
      setErr(zh ? '未找到可导入的 .json 岗位文件' : 'No importable .json role files found');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    setBotBatchReport(null);
    try {
      const payloadFiles = await Promise.all(
        files.map(async (f) => ({
          file: f.name,
          raw_json: await f.text(),
        })),
      );
      const res = await adminApi.importAdminMarketBatch(controller.api, { files: payloadFiles });
      const failed = (res.results ?? [])
        .filter((r) => !r.ok)
        .map((r) => ({ file: r.file, error: r.error || (zh ? '导入失败' : 'Import failed') }));
      setBotBatchReport({ imported: res.imported ?? 0, failed });
      await onReload();
      onTemplatesChanged?.();
      if (failed.length === 0) {
        setMsg(zh ? `批量上架完成：成功导入 ${res.imported} 个内置岗位模板` : `Batch publish complete: imported ${res.imported} built-in role templates`);
      }
    } catch (e) {
      setErr(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const handleBatchUploadSkills = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []).filter(
      (f) => /\.(md|markdown)$/i.test(f.name) && !f.name.startsWith('.'),
    );
    if (files.length === 0) {
      setErr(zh ? '未找到可导入的 .md 技能文件' : 'No importable .md skill files found');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    setSkillBatchReport(null);
    let ok = 0;
    const failed: Array<{ file: string; error: string }> = [];
    for (const f of files) {
      try {
        const parsed = normalizeUploadedSkillMarkdown(f.name, await f.text());
        await adminApi.saveAdminSkill(controller.api, {
          ...parsed,
          enabled: true,
        });
        ok += 1;
      } catch (e) {
        failed.push({
          file: f.name,
          error: errorMessageForUi(e),
        });
      }
    }
    setSkillBatchReport({ ok, failed });
    await onReload();
    setBusy(false);
    if (failed.length === 0) {
      setMsg(zh ? `成功上架 ${ok} 篇公共技能` : `Published ${ok} public skills`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Overview Cards & Hub Sync (hidden when embedded in full-screen /admin sidebar) */}
      {!controlledSection && <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setSection('users')}
          className={cn(
            'rounded-xl border p-2.5 text-left transition-colors',
            section === 'users'
              ? 'border-primary bg-primary/10'
              : 'border-border bg-background hover:bg-muted/60',
          )}
        >
          <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Users className="size-3.5" />
            <span>{zh ? '用户与云电脑' : 'Users & machines'}</span>
          </div>
          <div className="mt-1 font-mono text-sm font-semibold">{adminData.users.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setSection('apps')}
          className={cn(
            'rounded-xl border p-2.5 text-left transition-colors',
            section === 'apps'
              ? 'border-primary bg-primary/10'
              : 'border-border bg-background hover:bg-muted/60',
          )}
        >
          <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Plug className="size-3.5" />
            <span>{zh ? '应用与 MCP 目录' : 'Apps & MCP catalog'}</span>
          </div>
          <div className="mt-1 font-mono text-sm font-semibold">
            {adminData.catalog_apps.filter((a) => a.enabled).length} / {adminData.catalog_apps.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection('bots')}
          className={cn(
            'rounded-xl border p-2.5 text-left transition-colors',
            section === 'bots'
              ? 'border-primary bg-primary/10'
              : 'border-border bg-background hover:bg-muted/60',
          )}
        >
          <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Bot className="size-3.5" />
            <span>{zh ? '内置 Bot 与市场' : 'Built-in bots & market'}</span>
          </div>
          <div className="mt-1 font-mono text-sm font-semibold">
            {adminData.market.filter((m) => m.enabled).length} / {adminData.market.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection('skills')}
          className={cn(
            'rounded-xl border p-2.5 text-left transition-colors',
            section === 'skills'
              ? 'border-primary bg-primary/10'
              : 'border-border bg-background hover:bg-muted/60',
          )}
        >
          <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Sparkles className="size-3.5" />
            <span>{zh ? '公共技能库' : 'Public skills'}</span>
          </div>
          <div className="mt-1 font-mono text-sm font-semibold">
            {adminData.public_skills.filter((s) => s.enabled).length} / {adminData.public_skills.length}
          </div>
        </button>
      </div>}

      {!controlledSection && adminData.hub_status?.configured && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
          <div className="min-w-0">
            <div className="font-medium text-foreground">{zh ? '外部 VBot Hub' : 'External VBot Hub'}</div>
            <div className="truncate font-mono text-2xs text-muted-foreground">
              {hubVersionLabel(adminData.hub_status)}
              {adminData.hub_status.last_error ? ` · ${zh ? '错误' : 'Error'}: ${adminData.hub_status.last_error}` : ''}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void runAdminAction(async () => {
                await adminApi.syncAdminHub(controller.api);
                onTemplatesChanged?.();
                return zh
                  ? '已从外部 VBot Hub 热同步最新岗位模板、公共技能与 MCP 应用目录（管理员在线定制项自动保留）'
                  : 'Synced the latest role templates, public skills and MCP app catalog from the external VBot Hub (admin customizations are kept)';
              })
            }
          >
            <RefreshCw className="mr-1 size-3" />
            {zh ? '同步 Hub' : 'Sync hub'}
          </Button>
        </div>
      )}

      {/* 1. USERS MANAGEMENT */}
      {section === 'users' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-foreground">{zh ? '租户用户与持久云电脑管控' : 'Tenant users & persistent cloud machines'}</div>
              <div className="text-2xs text-muted-foreground">
                {zh ? '新建本地账号、重置本地密码、管理管理员角色、禁用/解封账号及清理已禁用账号数据。' : 'Create local accounts, reset local passwords, manage admin roles, disable/enable accounts and purge data of disabled accounts.'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder={zh ? '搜索用户 ID...' : 'Search user ID...'}
                  className="w-full rounded-lg border border-input bg-background py-1.5 pr-2.5 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateUserOpen((v) => !v)}
              >
                <Plus className="mr-1 size-3.5" />
                {zh ? '新建本地用户' : 'New local user'}
              </Button>
            </div>
          </div>

          {createUserOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const uname = newUsername.trim();
                if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) {
                  setErr(zh ? '用户名需为 2 到 32 位，且只能包含字母、数字、_ . -' : 'Username must be 2-32 characters: letters, digits, _ . -');
                  return;
                }
                if (newPassword.length < 6) {
                  setErr(zh ? '初始密码长度至少 6 位' : 'Initial password must be at least 6 characters');
                  return;
                }
                void runAdminAction(async () => {
                  await adminApi.createAdminUser(controller.api, {
                    username: uname,
                    password: newPassword,
                    is_admin: newIsAdmin,
                  });
                  setNewUsername('');
                  setNewPassword('');
                  setNewIsAdmin(false);
                  setCreateUserOpen(false);
                  return zh ? `已创建本地账号 ${uname}，用户现在可通过用户名与初始密码登录` : `Created local account ${uname}. The user can now sign in with the username and initial password`;
                });
              }}
              className="space-y-2.5 rounded-xl border border-primary/35 bg-primary/5 p-3.5"
            >
              <div className="font-semibold text-foreground">{zh ? '新建本地账号（供无企业 SSO 环境使用）' : 'New local account (for environments without enterprise SSO)'}</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder={zh ? '用户名（2~32 位 字母/数字/_.-）' : 'Username (2-32 chars: letters/digits/_.-)'}
                  className="rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={zh ? '初始密码（至少 6 位）' : 'Initial password (min. 6 characters)'}
                  className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={newIsAdmin}
                      onChange={(e) => setNewIsAdmin(e.target.checked)}
                    />
                    {zh ? '设为管理员' : 'Make admin'}
                  </label>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCreateUserOpen(false)}
                    >
                      {zh ? '取消' : 'Cancel'}
                    </Button>
                    <Button type="submit" size="sm" disabled={busy}>
                      {zh ? '创建账号' : 'Create account'}
                    </Button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {resetPassTarget && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (resetPassValue.length < 6) {
                  setErr(zh ? '新密码长度至少 6 位' : 'New password must be at least 6 characters');
                  return;
                }
                const target = resetPassTarget;
                const pass = resetPassValue;
                void runAdminAction(async () => {
                  await adminApi.updateAdminUser(controller.api, target.user_id, {
                    password: pass,
                  });
                  setResetPassTarget(null);
                  setResetPassValue('');
                  return zh ? `已为 ${userDisplay(target)} 设置新的本地登录密码` : `Set a new local password for ${userDisplay(target)}`;
                });
              }}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
            >
              <span className="font-medium text-foreground">
                {zh ? '为用户 ' : 'Set / reset local password for user '}<code>{userDisplay(resetPassTarget)}</code>
                {resetPassTarget.username && <span className="text-2xs text-muted-foreground"> ({resetPassTarget.user_id})</span>}
                {zh ? ' 设置/重置本地密码：' : ':'}
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={resetPassValue}
                  onChange={(e) => setResetPassValue(e.target.value)}
                  placeholder={zh ? '输入新密码（至少 6 位）' : 'New password (min. 6 characters)'}
                  className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setResetPassTarget(null);
                    setResetPassValue('');
                  }}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={busy || resetPassValue.length < 6}>
                  {zh ? '保存密码' : 'Save password'}
                </Button>
              </div>
            </form>
          )}

          {deletingUser && (
            <div className="space-y-2.5 rounded-xl border border-destructive/45 bg-destructive-subtle p-3.5">
              <div className="font-semibold text-destructive">
                {zh ? '永久删除已禁用用户：' : 'Permanently delete disabled user: '}{userDisplay(deletingUser)}
                {deletingUser.username && <span className="font-mono text-2xs font-normal"> ({deletingUser.user_id})</span>}
              </div>
              <p className="m-0 text-2xs leading-relaxed text-muted-foreground">
                {zh ? '该操作将彻底清除该用户名下的所有 Bot、会话记录、记忆、自建技能、外部应用连接、用量明细及云电脑实例，且不可恢复（平台公共技能与内置岗位模板不受影响）。' : 'This permanently removes all bots, sessions, memories, custom skills, external app connections, usage records and cloud machine. This cannot be undone (public skills and built-in role templates are not affected).'}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={zh ? `输入 ${deletingUser.user_id} 确认永久删除` : `Type ${deletingUser.user_id} to confirm permanent deletion`}
                  className="flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setDeletingUser(null);
                    setDeleteConfirmInput('');
                  }}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy || deleteConfirmInput.trim() !== deletingUser.user_id}
                  onClick={() =>
                    void runAdminAction(async () => {
                      const target = deletingUser;
                      await adminApi.deleteAdminUser(controller.api, target.user_id);
                      setDeletingUser(null);
                      setDeleteConfirmInput('');
                      return zh ? `已永久删除用户 ${userDisplay(target)}` : `Permanently deleted user ${userDisplay(target)}`;
                    })
                  }
                >
                  {zh ? '确认永久删除' : 'Confirm permanent deletion'}
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {filteredUsers.length === 0 && (
              <div className="rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                {zh ? '暂无匹配的用户记录' : 'No matching users'}
              </div>
            )}
            {filteredUsers.map((u) => {
              const isSelf = u.user_id === adminData.self_user_id;
              const hasByok = Boolean(u.has_byok);
              return (
                <div
                  key={u.user_id}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5',
                    u.disabled && 'opacity-70',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono font-medium">
                      <span data-slot="user-name">{userDisplay(u)}</span>
                      {u.username && u.username !== u.user_id && (
                        <span className="font-sans text-2xs text-muted-foreground">{u.user_id}</span>
                      )}
                      {(u.display_name || u.email) && (
                        <span className="font-sans text-2xs text-muted-foreground">
                          {[u.display_name, u.email].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {(u.auth_source === 'sso' || u.auth_source === 'hybrid') && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-sans text-2xs text-primary">
                          {u.auth_source === 'hybrid' ? (zh ? '本地+SSO' : 'Local+SSO') : 'SSO'}
                        </span>
                      )}
                      {isSelf && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-sans text-2xs text-primary">
                          {zh ? '我' : 'Me'}
                        </span>
                      )}
                      {u.is_admin && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-sans text-2xs text-amber-600 dark:text-amber-400">
                          {zh ? '管理员' : 'Admin'}
                        </span>
                      )}
                      {u.disabled && (
                        <span className="rounded bg-destructive/15 px-1.5 py-0.5 font-sans text-2xs text-destructive">
                          {zh ? '已禁用' : 'Disabled'}
                        </span>
                      )}
                      {hasByok && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-sans text-2xs text-emerald-600 dark:text-emerald-400">
                          BYOK
                        </span>
                      )}
                      {u.has_local_password && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-sans text-2xs text-muted-foreground">
                          {zh ? '本地密码' : 'Local password'}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-2xs text-muted-foreground">
                      {zh ? '同事' : 'Teammates'} {u.bot_count} · {zh ? '会话' : 'Sessions'} {u.session_count ?? 0} · {zh ? '云电脑' : 'Machine'} {u.machine_id || '—'} ({u.machine_status})
                      {u.default_model ? ` · ${zh ? '默认模型' : 'Default model'} ${u.default_model}` : ''}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={u.is_admin ? 'admin' : 'member'}
                      disabled={busy || isSelf}
                      title={isSelf ? (zh ? '不能修改当前自身的管理员角色' : 'You cannot change your own admin role') : (zh ? '切换成员 / 管理员角色' : 'Switch between member / admin role')}
                      onChange={(e) => {
                        const nextAdmin = e.target.value === 'admin';
                        void runAdminAction(async () => {
                          await adminApi.updateAdminUser(controller.api, u.user_id, {
                            is_admin: nextAdmin,
                          });
                          return zh ? `已将 ${userDisplay(u)} 设为${nextAdmin ? '管理员' : '普通成员'}` : `Set ${userDisplay(u)} as ${nextAdmin ? 'admin' : 'member'}`;
                        });
                      }}
                      className="h-7 rounded-lg border border-input bg-background px-2 text-2xs"
                    >
                      <option value="member">{zh ? '普通成员' : 'Member'}</option>
                      <option value="admin">{zh ? '管理员' : 'Admin'}</option>
                    </select>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setResetPassTarget(u);
                        setResetPassValue('');
                      }}
                    >
                      {zh ? '设密码' : 'Set password'}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      // 契约要求在路径中指定云电脑 ID（AdminUserSummary.machine_id）；用户尚无云电脑时无法控制。
                      disabled={busy || !u.machine_id || (u.disabled && u.machine_status !== 'ready')}
                      title={u.machine_id ? undefined : (zh ? '该用户尚未分配云电脑' : 'This user has no cloud machine yet')}
                      onClick={() =>
                        void runAdminAction(async () => {
                          const act = u.machine_status === 'ready' ? 'stop' : 'start';
                          await adminApi.controlAdminMachine(controller.api, u.machine_id, {
                            user_id: u.user_id,
                            action: act,
                          });
                          return act === 'stop'
                            ? (zh ? `已休眠 ${userDisplay(u)} 的云电脑` : `Hibernated machine of ${userDisplay(u)}`)
                            : (zh ? `已唤醒 ${userDisplay(u)} 的云电脑` : `Woke machine of ${userDisplay(u)}`);
                        })
                      }
                    >
                      <Power className="mr-1 size-3" />
                      {u.machine_status === 'ready' ? (zh ? '休眠云电脑' : 'Hibernate machine') : (zh ? '唤醒云电脑' : 'Wake machine')}
                    </Button>

                    {!isSelf && (
                      <Button
                        type="button"
                        size="sm"
                        variant={u.disabled ? 'default' : 'ghost'}
                        disabled={busy}
                        onClick={() =>
                          void runAdminAction(async () => {
                            await adminApi.updateAdminUser(controller.api, u.user_id, {
                                disabled: !u.disabled,
                            });
                            return u.disabled
                              ? (zh ? `已解封账号 ${userDisplay(u)}` : `Enabled account ${userDisplay(u)}`)
                              : (zh ? `已禁用账号 ${userDisplay(u)}` : `Disabled account ${userDisplay(u)}`);
                          })
                        }
                      >
                        {u.disabled ? (zh ? '解封账号' : 'Enable account') : (zh ? '禁用账号' : 'Disable account')}
                      </Button>
                    )}

                    {u.disabled && !isSelf && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setDeletingUser(u);
                          setDeleteConfirmInput('');
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. APPS / MCP CATALOG MANAGEMENT */}
      {section === 'apps' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-foreground">{zh ? '外部应用与 MCP 服务目录' : 'External apps & MCP service catalog'}</div>
              <div className="text-2xs text-muted-foreground">
                {zh ? '发布企业内部 MCP 服务或代码仓库连接项；上架后所有用户可在 Bot 集成面板一键配置连接。' : 'Publish internal MCP services or repository connections; once listed, all users can set them up in the bot integrations panel.'}
              </div>
            </div>
            <Button type="button" size="sm" disabled={busy} onClick={openNewAppEditor}>
              <Plus className="mr-1 size-3.5" />
              {zh ? '发布新应用' : 'Publish new app'}
            </Button>
          </div>

          {appDraft && (
            <div className="space-y-3 rounded-xl border border-primary/40 bg-background p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">
                  {appDraft.isNew ? (zh ? '发布新应用 / MCP 服务' : 'Publish new app / MCP service') : (zh ? `编辑应用：${appDraft.title || appDraft.slug}` : `Edit app: ${appDraft.title || appDraft.slug}`)}
                </div>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={appDraft.enabled}
                    onChange={(e) => setAppDraft({ ...appDraft, enabled: e.target.checked })}
                  />
                  <span>{zh ? '立即上架' : 'List immediately'}</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '应用标识 Slug（用于工具名前缀）' : 'App slug (used as tool name prefix)'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.slug}
                    disabled={!appDraft.isNew}
                    onChange={(e) => setAppDraft({ ...appDraft, slug: e.target.value })}
                    placeholder={zh ? '如 internal-crm' : 'e.g. internal-crm'}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '显示名称' : 'Display name'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.title}
                    onChange={(e) => setAppDraft({ ...appDraft, title: e.target.value })}
                    placeholder={zh ? '如 内部 CRM 系统' : 'e.g. Internal CRM'}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '服务协议类型' : 'Service protocol'}
                  </label>
                  <input
                    type="text"
                    list="catalog-app-kinds"
                    value={appDraft.kind}
                    onChange={(e) => setAppDraft({ ...appDraft, kind: e.target.value as CatalogAppKind })}
                    placeholder="mcp_http / coder / 自定义类型"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                  <datalist id="catalog-app-kinds">
                    <option value="mcp_http" />
                    <option value="coder" />
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '服务端点 URL' : 'Service endpoint URL'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.endpoint_url}
                    onChange={(e) => setAppDraft({ ...appDraft, endpoint_url: e.target.value })}
                    placeholder="https://mcp.example.com/mcp"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '认证方式' : 'Authentication'}
                  </label>
                  <select
                    value={appDraft.auth_type}
                    onChange={(e) =>
                      setAppDraft({
                        ...appDraft,
                        auth_type: e.target.value as 'none' | 'token' | 'oauth',
                      })
                    }
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  >
                    <option value="none">{zh ? '无需认证 (none)' : 'No authentication (none)'}</option>
                    <option value="token">{zh ? '个人访问令牌 / API Key (token)' : 'Personal access token / API key (token)'}</option>
                    <option value="oauth">{zh ? 'OAuth 2.0 登录授权 (oauth)' : 'OAuth 2.0 authorization (oauth)'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  {zh ? '功能简介' : 'Description'}
                </label>
                <input
                  type="text"
                  value={appDraft.description}
                  onChange={(e) => setAppDraft({ ...appDraft, description: e.target.value })}
                  placeholder={zh ? '简要说明此应用提供的工具能力' : 'Briefly describe the tools this app provides'}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '提供方（vbot / official）' : 'Provider (vbot / official)'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.provider}
                    onChange={(e) => setAppDraft({ ...appDraft, provider: e.target.value })}
                    placeholder="vbot"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '分组（family）' : 'Family'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.family}
                    onChange={(e) => setAppDraft({ ...appDraft, family: e.target.value })}
                    placeholder="github"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '用途（provides，逗号分隔）' : 'Provides (comma separated)'}
                  </label>
                  <input
                    type="text"
                    value={appDraft.provides_text}
                    onChange={(e) => setAppDraft({ ...appDraft, provides_text: e.target.value })}
                    placeholder="code_host"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '插件声明 plugin（JSON，可选）' : 'Plugin declaration (JSON, optional)'}
                  </label>
                  <textarea
                    rows={4}
                    value={appDraft.plugin_text}
                    onChange={(e) => setAppDraft({ ...appDraft, plugin_text: e.target.value })}
                    placeholder='{"version":1,"tool_service_url":"http://forge-mcp/mcp"}'
                    className="w-full rounded-lg border border-input bg-background p-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '平台约定 connection（JSON，可选）' : 'Connection declaration (JSON, optional)'}
                  </label>
                  <textarea
                    rows={4}
                    value={appDraft.connection_text}
                    onChange={(e) => setAppDraft({ ...appDraft, connection_text: e.target.value })}
                    placeholder='{"api_path":"/api/v1","probe_path":"/user"}'
                    className="w-full rounded-lg border border-input bg-background p-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  {zh ? '固定请求头（JSON 对象，可选）' : 'Fixed headers (JSON object, optional)'}
                </label>
                <textarea
                  rows={2}
                  value={appDraft.headers_text}
                  onChange={(e) => setAppDraft({ ...appDraft, headers_text: e.target.value })}
                  className="w-full rounded-lg border border-input bg-background p-2 font-mono text-xs"
                />
              </div>

              {appDraft.auth_type !== 'none' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                      {zh ? '凭据请求头名（Token Header）' : 'Credential header name (Token Header)'}
                    </label>
                    <input
                      type="text"
                      value={appDraft.token_header}
                      onChange={(e) => setAppDraft({ ...appDraft, token_header: e.target.value })}
                      placeholder="Authorization"
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                      {zh ? '凭据前缀（如 Bearer ，留空表示无前缀）' : 'Credential prefix (e.g. Bearer ; leave empty for none)'}
                    </label>
                    <input
                      type="text"
                      value={appDraft.token_prefix}
                      onChange={(e) => setAppDraft({ ...appDraft, token_prefix: e.target.value })}
                      placeholder="Bearer "
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              {appDraft.auth_type === 'token' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                      {zh ? '获取 Token 指引（展示给用户）' : 'How to get a token (shown to users)'}
                    </label>
                    <input
                      type="text"
                      value={appDraft.token_hint}
                      onChange={(e) => setAppDraft({ ...appDraft, token_hint: e.target.value })}
                      placeholder={zh ? '如：在个人设置 -> API Tokens 创建令牌' : 'e.g. Create a token under Settings -> API Tokens'}
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                      {zh ? 'OAuth Client ID（可选，GitHub 设备码登录用）' : 'OAuth Client ID (optional, for GitHub device-code sign-in)'}
                    </label>
                    <input
                      type="text"
                      value={appDraft.oauth_client_id}
                      onChange={(e) => setAppDraft({ ...appDraft, oauth_client_id: e.target.value })}
                      placeholder={zh ? '如 Ov23li...' : 'e.g. Ov23li...'}
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              {appDraft.auth_type === 'oauth' && (
                <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        {zh ? 'OAuth 授权地址（Authorize URL）' : 'OAuth authorize URL'}
                      </label>
                      <input
                        type="text"
                        value={appDraft.oauth_authorize_url}
                        onChange={(e) =>
                          setAppDraft({ ...appDraft, oauth_authorize_url: e.target.value })
                        }
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        {zh ? 'OAuth Token 交换地址（Token URL）' : 'OAuth token URL'}
                      </label>
                      <input
                        type="text"
                        value={appDraft.oauth_token_url}
                        onChange={(e) =>
                          setAppDraft({ ...appDraft, oauth_token_url: e.target.value })
                        }
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        {zh ? 'Client ID（留空则由用户各自填写）' : 'Client ID (leave empty to let each user enter their own)'}
                      </label>
                      <input
                        type="text"
                        value={appDraft.oauth_client_id}
                        onChange={(e) =>
                          setAppDraft({ ...appDraft, oauth_client_id: e.target.value })
                        }
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        Client Secret {appDraft.has_client_secret ? (zh ? '（已加密保存，留空保持不变）' : ' (stored encrypted; leave empty to keep)') : ''}
                      </label>
                      <input
                        type="password"
                        value={appDraft.oauth_client_secret}
                        onChange={(e) =>
                          setAppDraft({ ...appDraft, oauth_client_secret: e.target.value })
                        }
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="col-span-2">
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        {zh ? 'Scopes（空格分隔）' : 'Scopes (space-separated)'}
                      </label>
                      <input
                        type="text"
                        value={appDraft.oauth_scopes}
                        onChange={(e) => setAppDraft({ ...appDraft, oauth_scopes: e.target.value })}
                        placeholder="docx:document:readonly offline_access"
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                        {zh ? 'Token 请求体格式' : 'Token request body format'}
                      </label>
                      <select
                        value={appDraft.oauth_token_body}
                        onChange={(e) =>
                          setAppDraft({
                            ...appDraft,
                            oauth_token_body: e.target.value as 'form' | 'json',
                          })
                        }
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                      >
                        <option value="form">{zh ? 'form（标准 OAuth2）' : 'form (standard OAuth2)'}</option>
                        <option value="json">{zh ? 'json（飞书等）' : 'json (Feishu, etc.)'}</option>
                      </select>
                    </div>
                  </div>
                  <div className="font-mono text-2xs text-muted-foreground">
                    {zh ? 'OAuth 回调地址：' : 'OAuth callback URL: '}{serverHttpOrigin}/auth/mcp/oauth/callback
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setAppDraft(null)}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !appDraft.slug.trim() || !appDraft.endpoint_url.trim()}
                  onClick={() => void handleSaveApp()}
                >
                  {zh ? '保存应用' : 'Save app'}
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {adminData.catalog_apps.length === 0 && (
              <div className="rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                {zh ? '尚未登记任何应用目录项，点击右上角「发布新应用」添加' : 'No apps in the catalog yet. Click "Publish new app" at the top right to add one'}
              </div>
            )}
            {adminData.catalog_apps.map((app) => (
              <div
                key={app.app_id}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5',
                  !app.enabled && 'opacity-65',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-foreground">{app.title}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                      {app.slug}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                      {app.kind}
                    </span>
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-2xs',
                        app.enabled
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {app.enabled ? (zh ? '已上架' : 'Listed') : (zh ? '已下架' : 'Unlisted')}
                    </span>
                    <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                      {isHubSource(app.source) ? 'Hub' : (zh ? '管理员' : 'Admin')}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-2xs text-muted-foreground">
                    {AUTH_LABELS[app.auth_type]?.[zh ? 0 : 1] || app.auth_type} · {app.endpoint_url} ·{' '}
                    {app.connection_count ?? 0} {zh ? '个用户连接' : 'user connections'}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => openEditAppEditor(app)}
                  >
                    <Pencil className="mr-1 size-3" />
                    {zh ? '编辑' : 'Edit'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void runAdminAction(async () => {
                        await adminApi.toggleAdminMcpCatalogItem(controller.api, app.app_id, { enabled: !app.enabled });
                        return app.enabled
                          ? (zh ? `已下架应用「${app.title}」` : `Unlisted app "${app.title}"`)
                          : (zh ? `已上架应用「${app.title}」` : `Listed app "${app.title}"`);
                      })
                    }
                  >
                    {app.enabled ? (zh ? '下架' : 'Unlist') : (zh ? '上架' : 'List')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setConfirmation({
                        description: zh ? `确认删除应用目录项「${app.title}」？` : `Delete app catalog entry "${app.title}"?`,
                        remove: () => void runAdminAction(async () => {
                          await adminApi.deleteAdminMcpCatalogItem(controller.api, app.app_id);
                          return zh ? `已删除应用「${app.title}」` : `Deleted app "${app.title}"`;
                        }),
                      });
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. BUILTIN BOTS & MARKET TEMPLATES */}
      {section === 'bots' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-foreground">{zh ? '内置 Bot 岗位与市场模板管理' : 'Built-in bot roles & market templates'}</div>
              <div className="text-2xs text-muted-foreground">
                {zh ? '上架的 Bot 模板对全体用户在「新建同事 → 内置岗位 / 岗位市场」中立即可见，支持批量上传 .json 岗位包。' : 'Listed bot templates are immediately visible to all users under "New teammate → Built-in roles / Role market". Batch upload of .json role packages is supported.'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => botFileInputRef.current?.click()}
              >
                <Upload className="mr-1 size-3.5" />
                {zh ? '上传 .json' : 'Upload .json'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => botDirInputRef.current?.click()}
              >
                <FolderUp className="mr-1 size-3.5" />
                {zh ? '上传文件夹' : 'Upload folder'}
              </Button>
              <Button type="button" size="sm" disabled={busy} onClick={openNewBotEditor}>
                <Plus className="mr-1 size-3.5" />
                {zh ? '新建上架 Bot' : 'New listed bot'}
              </Button>
            </div>
          </div>

          <input
            ref={botFileInputRef}
            type="file"
            hidden
            multiple
            accept=".json,application/json"
            onChange={(e) => {
              void handleBatchUploadBots(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={botDirInputRef}
            type="file"
            hidden
            multiple
            {...({ webkitdirectory: '' } as Record<string, string>)}
            onChange={(e) => {
              void handleBatchUploadBots(e.target.files);
              e.target.value = '';
            }}
          />

          {botBatchReport && botBatchReport.failed.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-2xs">
              <div className="font-semibold text-foreground">
                {zh ? `批量导入结果：成功 ${botBatchReport.imported} 个，失败 ${botBatchReport.failed.length} 个` : `Batch import result: ${botBatchReport.imported} succeeded, ${botBatchReport.failed.length} failed`}
              </div>
              {botBatchReport.failed.map((f, idx) => (
                <div key={idx} className="font-mono text-destructive">
                  {f.file}: {f.error}
                </div>
              ))}
            </div>
          )}

          {botDraft && (
            <div className="space-y-3 rounded-xl border border-primary/40 bg-background p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">
                  {botDraft.isNew ? (zh ? '新建并上架内置 Bot 岗位' : 'Create and list built-in bot role') : (zh ? `编辑内置 Bot：${botDraft.name}` : `Edit built-in bot: ${botDraft.name}`)}
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={botDraft.default_primary}
                      onChange={(e) =>
                        setBotDraft({ ...botDraft, default_primary: e.target.checked })
                      }
                    />
                    <span>{zh ? '新用户默认主助理' : 'Default primary assistant for new users'}</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={botDraft.enabled}
                      onChange={(e) => setBotDraft({ ...botDraft, enabled: e.target.checked })}
                    />
                    <span>{zh ? '立即上架' : 'List immediately'}</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '头像 Emoji' : 'Avatar emoji'}
                  </label>
                  <input
                    type="text"
                    value={botDraft.avatar}
                    onChange={(e) => setBotDraft({ ...botDraft, avatar: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-center text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '岗位名称' : 'Role name'}
                  </label>
                  <input
                    type="text"
                    value={botDraft.name}
                    onChange={(e) => setBotDraft({ ...botDraft, name: e.target.value })}
                    placeholder={zh ? '如 数据分析专家' : 'e.g. Data analyst'}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '角色标识 Role' : 'Role ID'}
                  </label>
                  <input
                    type="text"
                    value={botDraft.role}
                    onChange={(e) => setBotDraft({ ...botDraft, role: e.target.value })}
                    placeholder={zh ? '如 analyst' : 'e.g. analyst'}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '首轮引导技能（可选）' : 'First-turn getting-started skill (optional)'}
                  </label>
                  <input
                    type="text"
                    list="admin-public-skill-names"
                    value={botDraft.getting_started}
                    onChange={(e) =>
                      setBotDraft({ ...botDraft, getting_started: e.target.value })
                    }
                    placeholder={zh ? '如 assistant-getting-started' : 'e.g. assistant-getting-started'}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                  <datalist id="admin-public-skill-names">
                    {adminData.public_skills
                      .filter((s) => s.enabled)
                      .map((s) => (
                        <option key={s.skill_id} value={s.name} />
                      ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  {zh ? '卡片一句话简介（Tagline）' : 'One-line card tagline'}
                </label>
                <input
                  type="text"
                  value={botDraft.tagline}
                  onChange={(e) => setBotDraft({ ...botDraft, tagline: e.target.value })}
                  placeholder={zh ? '展示在新建同事与岗位市场卡片上的简短职责描述' : 'Short role description shown on the new-teammate and role market cards'}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  {zh ? '岗位系统提示词（Instructions）' : 'Role instructions (system prompt)'}
                </label>
                <textarea
                  rows={7}
                  value={botDraft.instructions}
                  onChange={(e) => setBotDraft({ ...botDraft, instructions: e.target.value })}
                  placeholder={zh ? '定义该岗位的职责边界、作业规程与工具使用约定...' : 'Define the role scope, procedures and tool usage conventions...'}
                  className="w-full rounded-lg border border-input bg-background p-2.5 text-xs leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '工具白名单（逗号分隔，留空允许全部标准工具）' : 'Tool allowlist (comma-separated; leave empty to allow all standard tools)'}
                  </label>
                  <input
                    type="text"
                    value={botDraft.tools_text}
                    onChange={(e) => setBotDraft({ ...botDraft, tools_text: e.target.value })}
                    placeholder="Read, Write, Glob, Grep, Bash, AskUserQuestion"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    {zh ? '需审批正则规则（每行一条）' : 'Regex rules requiring approval (one per line)'}
                  </label>
                  <textarea
                    rows={2}
                    value={botDraft.require_rules_text}
                    onChange={(e) =>
                      setBotDraft({ ...botDraft, require_rules_text: e.target.value })
                    }
                    className="w-full rounded-lg border border-input bg-background p-2 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Bundled Skills & Memories */}
              <div className="grid grid-cols-2 gap-3 border-t border-border pt-2.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-semibold text-muted-foreground">
                      {zh ? '随包附带专属技能' : 'Bundled skills'} ({botDraft.skills.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setBotDraft({
                          ...botDraft,
                          skills: [
                            ...botDraft.skills,
                            { name: '', description: '', body: '' },
                          ],
                        })
                      }
                      className="text-2xs font-medium text-primary hover:underline"
                    >
                      {zh ? '+ 添加随包技能' : '+ Add bundled skill'}
                    </button>
                  </div>
                  {botDraft.skills.map((sk, idx) => (
                    <div key={idx} className="space-y-1.5 rounded-lg border border-border p-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sk.name}
                          onChange={(e) => {
                            const next = [...botDraft.skills];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setBotDraft({ ...botDraft, skills: next });
                          }}
                          placeholder="skill-slug"
                          className="w-32 rounded border border-input bg-background px-2 py-1 font-mono text-2xs"
                        />
                        <input
                          type="text"
                          value={sk.description}
                          onChange={(e) => {
                            const next = [...botDraft.skills];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setBotDraft({ ...botDraft, skills: next });
                          }}
                          placeholder={zh ? '触发时机描述' : 'When to trigger'}
                          className="flex-1 rounded border border-input bg-background px-2 py-1 text-2xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBotDraft({
                              ...botDraft,
                              skills: botDraft.skills.filter((_, j) => j !== idx),
                            })
                          }
                          className="text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={sk.body}
                        onChange={(e) => {
                          const next = [...botDraft.skills];
                          next[idx] = { ...next[idx], body: e.target.value };
                          setBotDraft({ ...botDraft, skills: next });
                        }}
                        placeholder={zh ? 'Markdown 技能正文...' : 'Markdown skill body...'}
                        className="w-full rounded border border-input bg-background p-1.5 font-mono text-2xs"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-semibold text-muted-foreground">
                      {zh ? '预置记忆条目' : 'Preset memories'} ({botDraft.memories.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setBotDraft({
                          ...botDraft,
                          memories: [...botDraft.memories, ''],
                        })
                      }
                      className="text-2xs font-medium text-primary hover:underline"
                    >
                      {zh ? '+ 添加预置记忆' : '+ Add preset memory'}
                    </button>
                  </div>
                  {botDraft.memories.map((mem, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={mem}
                        onChange={(e) => {
                          const next = [...botDraft.memories];
                          next[idx] = e.target.value;
                          setBotDraft({ ...botDraft, memories: next });
                        }}
                        placeholder={zh ? '导入该岗位后默认带入的记忆...' : 'Memory included by default when this role is imported...'}
                        className="flex-1 rounded border border-input bg-background px-2 py-1 text-2xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setBotDraft({
                            ...botDraft,
                            memories: botDraft.memories.filter((_, j) => j !== idx),
                          })
                        }
                        className="text-destructive"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setBotDraft(null)}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !botDraft.name.trim() || !botDraft.instructions.trim()}
                  onClick={() => void handleSaveBotTemplate()}
                >
                  {zh ? '保存岗位模板' : 'Save role template'}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {adminData.market.length === 0 && (
              <div className="col-span-2 rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                {zh ? '尚未上架任何内置 Bot 模板，可上传 .json 文件或点击「新建上架 Bot」' : 'No built-in bot templates listed yet. Upload a .json file or click "New listed bot"'}
              </div>
            )}
            {adminData.market.map((tpl) => (
              <div
                key={tpl.template_id}
                className={cn(
                  'flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background p-3.5',
                  !tpl.enabled && 'opacity-60',
                )}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <BotAvatar bot={tpl} size={26} />
                      <span className="truncate font-semibold text-foreground">{tpl.name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                        {tpl.role}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-2xs',
                          tpl.enabled
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {tpl.enabled ? (zh ? '已上架' : 'Listed') : (zh ? '已下架' : 'Unlisted')}
                      </span>
                      <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                        {isHubSource(tpl.source) ? (zh ? 'Hub 内置' : 'Hub built-in') : (zh ? '管理员' : 'Admin')}
                      </span>
                    </div>
                  </div>
                  <p className="m-0 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                    {tpl.tagline || tpl.package?.description || (zh ? '暂无简介' : 'No description')}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <span className="font-mono text-2xs text-muted-foreground">
                    {tpl.package?.getting_started ? `${zh ? '引导' : 'Getting started'}: ${tpl.package.getting_started}` : (zh ? '通用引导' : 'Generic getting started')}
                    {(tpl.package?.skills?.length ?? 0) > 0
                      ? ` · ${tpl.package!.skills.length} ${zh ? '技能' : 'skills'}`
                      : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => openEditBotEditor(tpl)}
                    >
                      {zh ? '编辑' : 'Edit'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void runAdminAction(async () => {
                          await adminApi.toggleAdminMarketTemplate(controller.api, tpl.template_id, { enabled: !tpl.enabled });
                          onTemplatesChanged?.();
                          return tpl.enabled
                            ? (zh ? `已下架岗位「${tpl.name}」` : `Unlisted role "${tpl.name}"`)
                            : (zh ? `已上架岗位「${tpl.name}」` : `Listed role "${tpl.name}"`);
                        })
                      }
                    >
                      {tpl.enabled ? (zh ? '下架' : 'Unlist') : (zh ? '上架' : 'List')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setConfirmation({
                          description: zh ? `确认删除岗位模板「${tpl.name}」？（已创建的同事不受影响）` : `Delete role template "${tpl.name}"? (Existing teammates are not affected)`,
                          remove: () => void runAdminAction(async () => {
                            await adminApi.deleteAdminMarketTemplate(controller.api, tpl.template_id);
                            onTemplatesChanged?.();
                            return zh ? `已删除岗位模板「${tpl.name}」` : `Deleted role template "${tpl.name}"`;
                          }),
                        });
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. PUBLIC SKILLS MANAGEMENT */}
      {section === 'skills' && (
        <div
          className={cn(
            'space-y-3 rounded-xl transition-colors',
            skillDragOver && 'ring-2 ring-primary ring-offset-2',
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setSkillDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setSkillDragOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setSkillDragOver(false);
            void handleBatchUploadSkills(e.dataTransfer.files);
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-foreground">{zh ? '平台公共技能库（全员可见）' : 'Platform public skills (visible to everyone)'}</div>
              <div className="text-2xs text-muted-foreground">
                {zh ? '上架的公共技能自动注入全体用户 Bot 的技能索引（支持多选或直接拖入 .md 文件批量上架）。' : 'Listed public skills are automatically added to the skill index of every bot (select multiple files or drag .md files here to publish in bulk).'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={skillQuery}
                  onChange={(e) => setSkillQuery(e.target.value)}
                  placeholder={zh ? '搜索技能名称或触发语...' : 'Search skill name or trigger...'}
                  className="w-full rounded-lg border border-input bg-background py-1.5 pr-2.5 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => skillFileInputRef.current?.click()}
              >
                <Upload className="mr-1 size-3.5" />
                {zh ? '上传 .md' : 'Upload .md'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() =>
                  setEditingSkill({
                    skill: null,
                    markdown:
                      zh
                        ? '---\nname: my-team-skill\ndescription: 遇到某类具体任务时使用。\n---\n\n# my-team-skill\n\n1. 第一步...\n2. 第二步...\n'
                        : '---\nname: my-team-skill\ndescription: Use when handling a specific kind of task.\n---\n\n# my-team-skill\n\n1. Step one...\n2. Step two...\n',
                  })
                }
              >
                <Plus className="mr-1 size-3.5" />
                {zh ? '新建技能' : 'New skill'}
              </Button>
            </div>
          </div>

          <input
            ref={skillFileInputRef}
            type="file"
            hidden
            multiple
            accept=".md,.markdown,text/markdown,text/plain"
            onChange={(e) => {
              void handleBatchUploadSkills(e.target.files);
              e.target.value = '';
            }}
          />

          {skillBatchReport && skillBatchReport.failed.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-2xs">
              <div className="font-semibold text-foreground">
                {zh ? `技能导入结果：成功 ${skillBatchReport.ok} 篇，失败 ${skillBatchReport.failed.length} 篇` : `Skill import result: ${skillBatchReport.ok} succeeded, ${skillBatchReport.failed.length} failed`}
              </div>
              {skillBatchReport.failed.map((f, idx) => (
                <div key={idx} className="font-mono text-destructive">
                  {f.file}: {f.error}
                </div>
              ))}
            </div>
          )}

          {editingSkill && (
            <div className="space-y-2.5 rounded-xl border border-primary/40 bg-background p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">
                  {editingSkill.skill
                    ? (zh ? `编辑公共技能：${editingSkill.skill.name}` : `Edit public skill: ${editingSkill.skill.name}`)
                    : (zh ? '新建上架公共技能（SKILL.md）' : 'Create and list public skill (SKILL.md)')}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => skillEditorFileRef.current?.click()}
                >
                  <Upload className="mr-1 size-3" />
                  {zh ? '从本地 .md 载入' : 'Load from local .md'}
                </Button>
                <input
                  ref={skillEditorFileRef}
                  type="file"
                  hidden
                  accept=".md,.markdown,text/markdown,text/plain"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const text = await f.text();
                    const parsed = normalizeUploadedSkillMarkdown(f.name, text);
                    setEditingSkill({
                      ...editingSkill,
                      markdown:
                        parsed.text ??
                        `---\nname: ${parsed.name}\ndescription: ${parsed.description}\n---\n\n${parsed.body}\n`,
                    });
                  }}
                />
              </div>
              <textarea
                rows={14}
                value={editingSkill.markdown}
                onChange={(e) =>
                  setEditingSkill({ ...editingSkill, markdown: e.target.value })
                }
                placeholder={zh ? '---\nname: my-skill\ndescription: 什么时候用\n---\n\n正文…' : '---\nname: my-skill\ndescription: When to use it\n---\n\nBody…'}
                className="w-full rounded-lg border border-input bg-background p-3 font-mono text-xs leading-relaxed"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setEditingSkill(null)}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !editingSkill.markdown.trim()}
                  onClick={() =>
                    void runAdminAction(async () => {
                      await adminApi.saveAdminSkill(controller.api, {
                        ...(editingSkill.skill ? { skill_id: editingSkill.skill.skill_id } : {}),
                        text: editingSkill.markdown,
                        enabled: editingSkill.skill ? editingSkill.skill.enabled : true,
                      });
                      setEditingSkill(null);
                      return zh ? '已保存公共技能' : 'Public skill saved';
                    })
                  }
                >
                  {zh ? '保存公共技能' : 'Save public skill'}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {filteredSkills.length === 0 && (
              <div className="col-span-2 rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                {zh ? '暂无匹配的公共技能，点击右上角「上传 .md」或将 Markdown 文件拖入此处' : 'No matching public skills. Click "Upload .md" at the top right or drag Markdown files here'}
              </div>
            )}
            {filteredSkills.map((sk) => (
              <div
                key={sk.skill_id}
                className={cn(
                  'flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background p-3.5',
                  !sk.enabled && 'opacity-60',
                )}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-semibold text-foreground">
                      {sk.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-2xs',
                          sk.enabled
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {sk.enabled ? (zh ? '已启用' : 'Enabled') : (zh ? '已下线' : 'Offline')}
                      </span>
                      <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                        {isHubSource(sk.source) ? (zh ? 'Hub 内置' : 'Hub built-in') : (zh ? '管理员' : 'Admin')}
                      </span>
                    </div>
                  </div>
                  <p className="m-0 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                    {sk.description}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <span className="text-2xs text-muted-foreground">
                    {zh ? `${sk.used_by_count ?? 0} 个 Bot 用过` : `Used by ${sk.used_by_count ?? 0} bots`}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        setEditingSkill({
                          skill: sk,
                          markdown: buildSkillMarkdown(sk),
                        })
                      }
                    >
                      {zh ? '编辑' : 'Edit'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void runAdminAction(async () => {
                          await adminApi.toggleAdminSkill(controller.api, sk.skill_id, { enabled: !sk.enabled });
                          return sk.enabled
                            ? (zh ? `已下线公共技能「${sk.name}」` : `Took public skill "${sk.name}" offline`)
                            : (zh ? `已上线公共技能「${sk.name}」` : `Brought public skill "${sk.name}" online`);
                        })
                      }
                    >
                      {sk.enabled ? (zh ? '下线' : 'Take offline') : (zh ? '上线' : 'Bring online')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setConfirmation({
                          description: zh ? `确认删除公共技能「${sk.name}」？` : `Delete public skill "${sk.name}"?`,
                          remove: () => void runAdminAction(async () => {
                            await adminApi.deleteAdminSkill(controller.api, sk.skill_id);
                            return zh ? `已删除公共技能「${sk.name}」` : `Deleted public skill "${sk.name}"`;
                          }),
                        });
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {confirmation && (
        <ConfirmAction
          title={zh ? '确认删除' : 'Confirm deletion'} description={confirmation.description} confirmLabel={zh ? '删除' : 'Delete'}
          onClose={() => setConfirmation(null)}
          onConfirm={() => {
            setConfirmation(null);
            if (!busy) confirmation.remove();
          }}
        />
      )}
    </div>
  );
}
