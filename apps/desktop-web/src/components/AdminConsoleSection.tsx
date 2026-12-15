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
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  AdminOverviewInfo,
  AdminUserInfo,
  BotSkillItem,
  BotSpecPackageInfo,
  BotSpecSkillDef,
  CatalogAppItem,
  MarketTemplateItem,
} from '../botClient.ts';

export type AdminTab = 'users' | 'apps' | 'bots' | 'skills';

interface AdminConsoleSectionProps {
  controller: CloudBotBridgeController;
  adminData: AdminOverviewInfo;
  busy: boolean;
  setBusy: (v: boolean) => void;
  setMsg: (msg: string | null) => void;
  setErr: (err: string | null) => void;
  onReload: () => Promise<void>;
  onTemplatesChanged?: () => void;
  /** When controlled by the full-screen /admin sidebar, hide the internal 4-tab bar. */
  controlledSection?: AdminTab;
}

interface AppEditorDraft {
  isNew: boolean;
  app_id: string;
  slug: string;
  title: string;
  description: string;
  kind: string;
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

const AUTH_LABELS: Record<string, string> = {
  none: '无需认证',
  token: '手填 Token',
  oauth: 'OAuth 登录授权',
};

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
  const [confirmation, setConfirmation] = useState<{ description: string; remove: () => void } | null>(null);
  const [localSection, setSection] = useState<AdminTab>('users');
  const section = controlledSection ?? localSection;

  // Users state
  const [userQuery, setUserQuery] = useState('');
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [resetPassTarget, setResetPassTarget] = useState<AdminUserInfo | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');
  const [deletingUser, setDeletingUser] = useState<AdminUserInfo | null>(null);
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
    const raw = controller.getSnapshot().config.serverUrl.trim() || 'http://127.0.0.1:8787';
    return raw.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/+$/, '');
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
      setErr(e instanceof Error ? e.message : String(e));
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
        u.org_id.toLowerCase().includes(q) ||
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
        setErr('固定请求头必须是合法 JSON 对象，例如 {"X-Custom-Header": "value"}');
        return;
      }
    }
    await runAdminAction(async () => {
      await controller.callCloudRpc('admin.mcp.catalog.save', {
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
      });
      setAppDraft(null);
      return appDraft.isNew ? '已发布并上架新应用' : '已保存应用配置';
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
      setErr('请填写 Bot 名称与岗位设定（Instructions）');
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
      await controller.callCloudRpc('admin.market.save', {
        template_id: botDraft.template_id.trim(),
        tagline: botDraft.tagline.trim() || cleanName,
        enabled: botDraft.enabled,
        package: pkg,
      });
      setBotDraft(null);
      onTemplatesChanged?.();
      return botDraft.isNew ? `已上架内置岗位「${cleanName}」` : `已更新岗位模板「${cleanName}」`;
    });
  };

  const handleBatchUploadBots = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []).filter(
      (f) => /\.json$/i.test(f.name) && !f.name.startsWith('.'),
    );
    if (files.length === 0) {
      setErr('未找到可导入的 .json 岗位文件');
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
      const res = await controller.callCloudRpc<{
        imported: number;
        results: Array<{ file: string; ok: boolean; error?: string }>;
      }>('admin.market.import_batch', { files: payloadFiles });
      const failed = (res.results ?? [])
        .filter((r) => !r.ok)
        .map((r) => ({ file: r.file, error: r.error || '导入失败' }));
      setBotBatchReport({ imported: res.imported ?? 0, failed });
      await onReload();
      onTemplatesChanged?.();
      if (failed.length === 0) {
        setMsg(`批量上架完成：成功导入 ${res.imported} 个内置岗位模板`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleBatchUploadSkills = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []).filter(
      (f) => /\.(md|markdown)$/i.test(f.name) && !f.name.startsWith('.'),
    );
    if (files.length === 0) {
      setErr('未找到可导入的 .md 技能文件');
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
        await controller.callCloudRpc('admin.skills.save', {
          ...parsed,
          enabled: true,
        });
        ok += 1;
      } catch (e) {
        failed.push({
          file: f.name,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    setSkillBatchReport({ ok, failed });
    await onReload();
    setBusy(false);
    if (failed.length === 0) {
      setMsg(`成功上架 ${ok} 篇公共技能`);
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
            <span>用户与云电脑</span>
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
            <span>应用与 MCP 目录</span>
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
            <span>内置 Bot 与市场</span>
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
            <span>公共技能库</span>
          </div>
          <div className="mt-1 font-mono text-sm font-semibold">
            {adminData.public_skills.filter((s) => s.enabled).length} / {adminData.public_skills.length}
          </div>
        </button>
      </div>}

      {!controlledSection && adminData.hub_status?.configured && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
          <div className="min-w-0">
            <div className="font-medium text-foreground">外部 VBot Hub 热同步目录</div>
            <div className="truncate font-mono text-2xs text-muted-foreground">
              {adminData.hub_status.hub_dir || '已配置外部 Hub 目录'}
              {adminData.hub_status.last_error ? ` · 错误: ${adminData.hub_status.last_error}` : ''}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void runAdminAction(async () => {
                await controller.callCloudRpc('admin.hub.sync', {});
                onTemplatesChanged?.();
                return '已从外部 VBot Hub 热同步最新岗位模板、公共技能与 MCP 应用目录（管理员在线定制项自动保留）';
              })
            }
          >
            <RefreshCw className="mr-1 size-3" />
            同步 Hub
          </Button>
        </div>
      )}

      {/* 1. USERS MANAGEMENT */}
      {section === 'users' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-foreground">租户用户与持久云电脑管控</div>
              <div className="text-2xs text-muted-foreground">
                新建本地账号、重置本地密码、管理管理员角色、禁用/解封账号及清理已禁用账号数据。
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="搜索用户 ID / 组织..."
                  className="w-full rounded-lg border border-input bg-background py-1.5 pr-2.5 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateUserOpen((v) => !v)}
              >
                <Plus className="mr-1 size-3.5" />
                新建本地用户
              </Button>
            </div>
          </div>

          {createUserOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const uname = newUsername.trim();
                if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) {
                  setErr('用户名需为 2 到 32 位，且只能包含字母、数字、_ . -');
                  return;
                }
                if (newPassword.length < 6) {
                  setErr('初始密码长度至少 6 位');
                  return;
                }
                void runAdminAction(async () => {
                  await controller.callCloudRpc('admin.users.create', {
                    username: uname,
                    password: newPassword,
                    is_admin: newIsAdmin,
                  });
                  setNewUsername('');
                  setNewPassword('');
                  setNewIsAdmin(false);
                  setCreateUserOpen(false);
                  return `已创建本地账号 ${uname}，用户现在可通过用户名与初始密码登录`;
                });
              }}
              className="space-y-2.5 rounded-xl border border-primary/35 bg-primary/5 p-3.5"
            >
              <div className="font-semibold text-foreground">新建本地账号（供无企业 SSO 环境使用）</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="用户名（2~32 位 字母/数字/_.-）"
                  className="rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="初始密码（至少 6 位）"
                  className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={newIsAdmin}
                      onChange={(e) => setNewIsAdmin(e.target.checked)}
                    />
                    设为管理员
                  </label>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCreateUserOpen(false)}
                    >
                      取消
                    </Button>
                    <Button type="submit" size="sm" disabled={busy}>
                      创建账号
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
                  setErr('新密码长度至少 6 位');
                  return;
                }
                const target = resetPassTarget;
                const pass = resetPassValue;
                void runAdminAction(async () => {
                  await controller.callCloudRpc('admin.users.update', {
                    org_id: target.org_id,
                    user_id: target.user_id,
                    password: pass,
                  });
                  setResetPassTarget(null);
                  setResetPassValue('');
                  return `已为 ${target.user_id} 设置新的本地登录密码`;
                });
              }}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
            >
              <span className="font-medium text-foreground">
                为用户 <code>{resetPassTarget.user_id}</code> 设置/重置本地密码：
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={resetPassValue}
                  onChange={(e) => setResetPassValue(e.target.value)}
                  placeholder="输入新密码（至少 6 位）"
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
                  取消
                </Button>
                <Button type="submit" size="sm" disabled={busy || resetPassValue.length < 6}>
                  保存密码
                </Button>
              </div>
            </form>
          )}

          {deletingUser && (
            <div className="space-y-2.5 rounded-xl border border-destructive/45 bg-destructive-subtle p-3.5">
              <div className="font-semibold text-destructive">
                永久删除已禁用用户：{deletingUser.user_id} ({deletingUser.org_id})
              </div>
              <p className="m-0 text-2xs leading-relaxed text-muted-foreground">
                该操作将彻底清除该用户名下的所有 Bot、会话记录、记忆、自建技能、外部应用连接、用量明细及云电脑实例，且不可恢复（平台公共技能与内置岗位模板不受影响）。
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={`输入 ${deletingUser.user_id} 确认永久删除`}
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
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy || deleteConfirmInput.trim() !== deletingUser.user_id}
                  onClick={() =>
                    void runAdminAction(async () => {
                      const target = deletingUser;
                      await controller.callCloudRpc('admin.users.delete', {
                        org_id: target.org_id,
                        user_id: target.user_id,
                      });
                      setDeletingUser(null);
                      setDeleteConfirmInput('');
                      return `已永久删除用户 ${target.user_id}`;
                    })
                  }
                >
                  确认永久删除
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {filteredUsers.length === 0 && (
              <div className="rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                暂无匹配的用户记录
              </div>
            )}
            {filteredUsers.map((u) => {
              const isSelf =
                u.user_id === adminData.self_user_id &&
                (!adminData.self_org_id || u.org_id === adminData.self_org_id);
              const hasByok = Boolean(u.has_byok || u.has_byok_llm);
              return (
                <div
                  key={`${u.org_id}:${u.user_id}`}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5',
                    u.disabled && 'opacity-70',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono font-medium">
                      <span>{u.user_id}</span>
                      <span className="text-2xs text-muted-foreground">({u.org_id})</span>
                      {isSelf && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-sans text-2xs text-primary">
                          我
                        </span>
                      )}
                      {u.is_admin && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-sans text-2xs text-amber-600 dark:text-amber-400">
                          管理员
                        </span>
                      )}
                      {u.disabled && (
                        <span className="rounded bg-destructive/15 px-1.5 py-0.5 font-sans text-2xs text-destructive">
                          已禁用
                        </span>
                      )}
                      {hasByok && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-sans text-2xs text-emerald-600 dark:text-emerald-400">
                          BYOK
                        </span>
                      )}
                      {u.has_local_password && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-sans text-2xs text-muted-foreground">
                          本地密码
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-2xs text-muted-foreground">
                      同事 {u.bot_count} · 会话 {u.session_count ?? 0} · 云电脑 {u.machine_id || '—'} ({u.machine_status})
                      {u.default_model ? ` · 默认模型 ${u.default_model}` : ''}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={u.is_admin ? 'admin' : 'member'}
                      disabled={busy || isSelf}
                      title={isSelf ? '不能修改当前自身的管理员角色' : '切换成员 / 管理员角色'}
                      onChange={(e) => {
                        const nextAdmin = e.target.value === 'admin';
                        void runAdminAction(async () => {
                          await controller.callCloudRpc('admin.users.update', {
                            org_id: u.org_id,
                            user_id: u.user_id,
                            is_admin: nextAdmin,
                          });
                          return `已将 ${u.user_id} 设为${nextAdmin ? '管理员' : '普通成员'}`;
                        });
                      }}
                      className="h-7 rounded-lg border border-input bg-background px-2 text-2xs"
                    >
                      <option value="member">普通成员</option>
                      <option value="admin">管理员</option>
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
                      设密码
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy || (u.disabled && u.machine_status !== 'ready')}
                      onClick={() =>
                        void runAdminAction(async () => {
                          const act = u.machine_status === 'ready' ? 'stop' : 'start';
                          await controller.callCloudRpc('admin.machines.control', {
                            org_id: u.org_id,
                            user_id: u.user_id,
                            action: act,
                          });
                          return act === 'stop'
                            ? `已休眠 ${u.user_id} 的云电脑`
                            : `已唤醒 ${u.user_id} 的云电脑`;
                        })
                      }
                    >
                      <Power className="mr-1 size-3" />
                      {u.machine_status === 'ready' ? '休眠云电脑' : '唤醒云电脑'}
                    </Button>

                    {!isSelf && (
                      <Button
                        type="button"
                        size="sm"
                        variant={u.disabled ? 'default' : 'ghost'}
                        disabled={busy}
                        onClick={() =>
                          void runAdminAction(async () => {
                            await controller.callCloudRpc('admin.users.update', {
                              org_id: u.org_id,
                              user_id: u.user_id,
                              disabled: !u.disabled,
                            });
                            return u.disabled
                              ? `已解封账号 ${u.user_id}`
                              : `已禁用账号 ${u.user_id}`;
                          })
                        }
                      >
                        {u.disabled ? '解封账号' : '禁用账号'}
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
              <div className="text-sm font-semibold text-foreground">外部应用与 MCP 服务目录</div>
              <div className="text-2xs text-muted-foreground">
                发布企业内部 MCP 服务或代码仓库连接项；上架后所有用户可在 Bot 集成面板一键配置连接。
              </div>
            </div>
            <Button type="button" size="sm" disabled={busy} onClick={openNewAppEditor}>
              <Plus className="mr-1 size-3.5" />
              发布新应用
            </Button>
          </div>

          {appDraft && (
            <div className="space-y-3 rounded-xl border border-primary/40 bg-background p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">
                  {appDraft.isNew ? '发布新应用 / MCP 服务' : `编辑应用：${appDraft.title || appDraft.slug}`}
                </div>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={appDraft.enabled}
                    onChange={(e) => setAppDraft({ ...appDraft, enabled: e.target.checked })}
                  />
                  <span>立即上架</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    应用标识 Slug（用于工具名前缀）
                  </label>
                  <input
                    type="text"
                    value={appDraft.slug}
                    disabled={!appDraft.isNew}
                    onChange={(e) => setAppDraft({ ...appDraft, slug: e.target.value })}
                    placeholder="如 internal-crm"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    显示名称
                  </label>
                  <input
                    type="text"
                    value={appDraft.title}
                    onChange={(e) => setAppDraft({ ...appDraft, title: e.target.value })}
                    placeholder="如 内部 CRM 系统"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    服务协议类型
                  </label>
                  <select
                    value={appDraft.kind}
                    onChange={(e) => setAppDraft({ ...appDraft, kind: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  >
                    <option value="mcp_http">Streamable HTTP MCP (mcp_http)</option>
                    <option value="github">GitHub API (github)</option>
                    <option value="gitea">Gitea API (gitea)</option>
                    <option value="coder">K8s Coder (coder)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    服务端点 URL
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
                    认证方式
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
                    <option value="none">无需认证 (none)</option>
                    <option value="token">个人访问令牌 / API Key (token)</option>
                    <option value="oauth">OAuth 2.0 登录授权 (oauth)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  功能简介
                </label>
                <input
                  type="text"
                  value={appDraft.description}
                  onChange={(e) => setAppDraft({ ...appDraft, description: e.target.value })}
                  placeholder="简要说明此应用提供的工具能力"
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  固定请求头（JSON 对象，可选）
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
                      凭据请求头名（Token Header）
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
                      凭据前缀（如 Bearer ，留空表示无前缀）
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
                      获取 Token 指引（展示给用户）
                    </label>
                    <input
                      type="text"
                      value={appDraft.token_hint}
                      onChange={(e) => setAppDraft({ ...appDraft, token_hint: e.target.value })}
                      placeholder="如：在个人设置 -> API Tokens 创建令牌"
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                      OAuth Client ID（可选，GitHub 设备码登录用）
                    </label>
                    <input
                      type="text"
                      value={appDraft.oauth_client_id}
                      onChange={(e) => setAppDraft({ ...appDraft, oauth_client_id: e.target.value })}
                      placeholder="如 Ov23li..."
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
                        OAuth 授权地址（Authorize URL）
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
                        OAuth Token 交换地址（Token URL）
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
                        Client ID（留空则由用户各自填写）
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
                        Client Secret {appDraft.has_client_secret ? '（已加密保存，留空保持不变）' : ''}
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
                        Scopes（空格分隔）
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
                        Token 请求体格式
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
                        <option value="form">form（标准 OAuth2）</option>
                        <option value="json">json（飞书等）</option>
                      </select>
                    </div>
                  </div>
                  <div className="font-mono text-2xs text-muted-foreground">
                    OAuth 回调地址：{serverHttpOrigin}/auth/mcp/oauth/callback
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
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !appDraft.slug.trim() || !appDraft.endpoint_url.trim()}
                  onClick={() => void handleSaveApp()}
                >
                  保存应用
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {adminData.catalog_apps.length === 0 && (
              <div className="rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                尚未登记任何应用目录项，点击右上角「发布新应用」添加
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
                      {app.enabled ? '已上架' : '已下架'}
                    </span>
                    <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                      {isHubSource(app.source) ? 'Hub' : '管理员'}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-2xs text-muted-foreground">
                    {AUTH_LABELS[app.auth_type] || app.auth_type} · {app.endpoint_url} ·{' '}
                    {app.connection_count ?? 0} 个用户连接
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
                    编辑
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void runAdminAction(async () => {
                        await controller.callCloudRpc('admin.mcp.catalog.toggle', {
                          app_id: app.app_id,
                          enabled: !app.enabled,
                        });
                        return app.enabled ? `已下架应用「${app.title}」` : `已上架应用「${app.title}」`;
                      })
                    }
                  >
                    {app.enabled ? '下架' : '上架'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setConfirmation({
                        description: `确认删除应用目录项「${app.title}」？`,
                        remove: () => void runAdminAction(async () => {
                          await controller.callCloudRpc('admin.mcp.catalog.delete', {
                            app_id: app.app_id,
                          });
                          return `已删除应用「${app.title}」`;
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
              <div className="text-sm font-semibold text-foreground">内置 Bot 岗位与市场模板管理</div>
              <div className="text-2xs text-muted-foreground">
                上架的 Bot 模板对全体用户在「新建同事 → 内置岗位 / 岗位市场」中立即可见，支持批量上传 .json 岗位包。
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
                上传 .json
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => botDirInputRef.current?.click()}
              >
                <FolderUp className="mr-1 size-3.5" />
                上传文件夹
              </Button>
              <Button type="button" size="sm" disabled={busy} onClick={openNewBotEditor}>
                <Plus className="mr-1 size-3.5" />
                新建上架 Bot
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
                批量导入结果：成功 {botBatchReport.imported} 个，失败 {botBatchReport.failed.length} 个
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
                  {botDraft.isNew ? '新建并上架内置 Bot 岗位' : `编辑内置 Bot：${botDraft.name}`}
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
                    <span>新用户默认主助理</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={botDraft.enabled}
                      onChange={(e) => setBotDraft({ ...botDraft, enabled: e.target.checked })}
                    />
                    <span>立即上架</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    头像 Emoji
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
                    岗位名称
                  </label>
                  <input
                    type="text"
                    value={botDraft.name}
                    onChange={(e) => setBotDraft({ ...botDraft, name: e.target.value })}
                    placeholder="如 数据分析专家"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    角色标识 Role
                  </label>
                  <input
                    type="text"
                    value={botDraft.role}
                    onChange={(e) => setBotDraft({ ...botDraft, role: e.target.value })}
                    placeholder="如 analyst"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    首轮引导技能（可选）
                  </label>
                  <input
                    type="text"
                    list="admin-public-skill-names"
                    value={botDraft.getting_started}
                    onChange={(e) =>
                      setBotDraft({ ...botDraft, getting_started: e.target.value })
                    }
                    placeholder="如 assistant-getting-started"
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
                  卡片一句话简介（Tagline）
                </label>
                <input
                  type="text"
                  value={botDraft.tagline}
                  onChange={(e) => setBotDraft({ ...botDraft, tagline: e.target.value })}
                  placeholder="展示在新建同事与岗位市场卡片上的简短职责描述"
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                  岗位系统提示词（Instructions）
                </label>
                <textarea
                  rows={7}
                  value={botDraft.instructions}
                  onChange={(e) => setBotDraft({ ...botDraft, instructions: e.target.value })}
                  placeholder="定义该岗位的职责边界、作业规程与工具使用约定..."
                  className="w-full rounded-lg border border-input bg-background p-2.5 text-xs leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-2xs font-medium text-muted-foreground">
                    工具白名单（逗号分隔，留空允许全部标准工具）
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
                    需审批正则规则（每行一条）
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
                      随包附带专属技能 ({botDraft.skills.length})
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
                      + 添加随包技能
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
                          placeholder="触发时机描述"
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
                        placeholder="Markdown 技能正文..."
                        className="w-full rounded border border-input bg-background p-1.5 font-mono text-2xs"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-semibold text-muted-foreground">
                      预置记忆条目 ({botDraft.memories.length})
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
                      + 添加预置记忆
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
                        placeholder="导入该岗位后默认带入的记忆..."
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
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !botDraft.name.trim() || !botDraft.instructions.trim()}
                  onClick={() => void handleSaveBotTemplate()}
                >
                  保存岗位模板
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {adminData.market.length === 0 && (
              <div className="col-span-2 rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                尚未上架任何内置 Bot 模板，可上传 .json 文件或点击「新建上架 Bot」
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
                        {tpl.enabled ? '已上架' : '已下架'}
                      </span>
                      <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                        {isHubSource(tpl.source) ? 'Hub 内置' : '管理员'}
                      </span>
                    </div>
                  </div>
                  <p className="m-0 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                    {tpl.tagline || tpl.package?.description || '暂无简介'}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <span className="font-mono text-2xs text-muted-foreground">
                    {tpl.package?.getting_started ? `引导: ${tpl.package.getting_started}` : '通用引导'}
                    {(tpl.package?.skills?.length ?? 0) > 0
                      ? ` · ${tpl.package!.skills.length} 技能`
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
                      编辑
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void runAdminAction(async () => {
                          await controller.callCloudRpc('admin.market.toggle', {
                            template_id: tpl.template_id,
                            enabled: !tpl.enabled,
                          });
                          onTemplatesChanged?.();
                          return tpl.enabled
                            ? `已下架岗位「${tpl.name}」`
                            : `已上架岗位「${tpl.name}」`;
                        })
                      }
                    >
                      {tpl.enabled ? '下架' : '上架'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setConfirmation({
                          description: `确认删除岗位模板「${tpl.name}」？（已创建的同事不受影响）`,
                          remove: () => void runAdminAction(async () => {
                            await controller.callCloudRpc('admin.market.delete', {
                              template_id: tpl.template_id,
                            });
                            onTemplatesChanged?.();
                            return `已删除岗位模板「${tpl.name}」`;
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
              <div className="text-sm font-semibold text-foreground">平台公共技能库（全员可见）</div>
              <div className="text-2xs text-muted-foreground">
                上架的公共技能自动注入全体用户 Bot 的技能索引（支持多选或直接拖入 .md 文件批量上架）。
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={skillQuery}
                  onChange={(e) => setSkillQuery(e.target.value)}
                  placeholder="搜索技能名称或触发语..."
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
                上传 .md
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() =>
                  setEditingSkill({
                    skill: null,
                    markdown:
                      '---\nname: my-team-skill\ndescription: 遇到某类具体任务时使用。\n---\n\n# my-team-skill\n\n1. 第一步...\n2. 第二步...\n',
                  })
                }
              >
                <Plus className="mr-1 size-3.5" />
                新建技能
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
                技能导入结果：成功 {skillBatchReport.ok} 篇，失败 {skillBatchReport.failed.length} 篇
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
                    ? `编辑公共技能：${editingSkill.skill.name}`
                    : '新建上架公共技能（SKILL.md）'}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => skillEditorFileRef.current?.click()}
                >
                  <Upload className="mr-1 size-3" />
                  从本地 .md 载入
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
                placeholder={'---\nname: my-skill\ndescription: 什么时候用\n---\n\n正文…'}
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
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !editingSkill.markdown.trim()}
                  onClick={() =>
                    void runAdminAction(async () => {
                      await controller.callCloudRpc('admin.skills.save', {
                        ...(editingSkill.skill ? { skill_id: editingSkill.skill.skill_id } : {}),
                        text: editingSkill.markdown,
                        enabled: editingSkill.skill ? editingSkill.skill.enabled : true,
                      });
                      setEditingSkill(null);
                      return '已保存公共技能';
                    })
                  }
                >
                  保存公共技能
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {filteredSkills.length === 0 && (
              <div className="col-span-2 rounded-xl border border-dashed border-border py-6 text-center text-muted-foreground">
                暂无匹配的公共技能，点击右上角「上传 .md」或将 Markdown 文件拖入此处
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
                        {sk.enabled ? '已启用' : '已下线'}
                      </span>
                      <span className="rounded bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                        {isHubSource(sk.source) ? 'Hub 内置' : '管理员'}
                      </span>
                    </div>
                  </div>
                  <p className="m-0 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                    {sk.description}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <span className="text-2xs text-muted-foreground">
                    {sk.used_by_count ?? 0} 个 Bot 用过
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
                      编辑
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void runAdminAction(async () => {
                          await controller.callCloudRpc('admin.skills.toggle', {
                            skill_id: sk.skill_id,
                            enabled: !sk.enabled,
                          });
                          return sk.enabled
                            ? `已下线公共技能「${sk.name}」`
                            : `已上线公共技能「${sk.name}」`;
                        })
                      }
                    >
                      {sk.enabled ? '下线' : '上线'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setConfirmation({
                          description: `确认删除公共技能「${sk.name}」？`,
                          remove: () => void runAdminAction(async () => {
                            await controller.callCloudRpc('admin.skills.delete', {
                              skill_id: sk.skill_id,
                            });
                            return `已删除公共技能「${sk.name}」`;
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
          title="确认删除" description={confirmation.description} confirmLabel="删除"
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
