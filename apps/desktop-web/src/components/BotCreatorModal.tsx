import { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Share2, Upload, UserPlus, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@vbot/ui/components/tabs';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { BotAvatar } from './BotAvatar.tsx';
import { botRoleLabel, seaAnimals, suggestAvatar, type SeaAnimal } from './botIdentity.ts';
import { confirmedToolPerms, parseSpecPlugins, selectAllPlugins, selectedPlugins, togglePluginTool, type BotPluginRef, type PluginSelection } from './botPlugins.ts';
import { toolDisplayName } from './botToolCatalog.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { botsApi, integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import type {
  BotSharePreviewInfo,
  BotSummary,
  BotTemplate,
  CreateBotParams,
  GrokLinkPreviewInfo,
} from '../botClient.ts';

type AppConnection = components['schemas']['AppConnection'];
type CatalogApp = components['schemas']['CatalogApp'];

/** 插件工具勾选列表：写操作标出，强制确认的工具额外提示；未连接的插件给出「现在连接」入口。 */
function PluginToolList({ zh, plugins, selection, connectedSlugs, catalog, onToggle, onOpenApps }: {
  zh: boolean;
  plugins: BotPluginRef[];
  selection: PluginSelection;
  connectedSlugs: Set<string>;
  catalog: Map<string, CatalogApp>;
  onToggle: (app: string, tool: string) => void;
  onOpenApps?: () => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-xs">
      {plugins.map((ref) => {
        const connected = connectedSlugs.has(ref.app);
        const declared = catalog.get(ref.app)?.tools ?? [];
        return (
          <div key={ref.app} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
              <span>{catalog.get(ref.app)?.title || ref.app}</span>
              <span className={connected ? 'text-success' : 'text-warning'}>
                {connected ? (zh ? '已连接' : 'Connected') : (zh ? '未连接' : 'Not connected')}
              </span>
            </div>
            {!connected && (
              <p className="text-2xs text-muted-foreground">
                {zh ? `创建后连接「${catalog.get(ref.app)?.title || ref.app}」，再到同事详情里授权。` : `Connect ${catalog.get(ref.app)?.title || ref.app} after creating, then grant access in the teammate details.`}
                {onOpenApps && (
                  <button type="button" className="ml-1 text-link underline-offset-2 hover:underline" onClick={onOpenApps}>
                    {zh ? '现在连接' : 'Connect now'}
                  </button>
                )}
              </p>
            )}
            {(ref.tools ?? []).map((tool) => {
              const meta = declared.find((t) => t.name === tool);
              return (
                <label key={tool} className="flex items-center gap-2 text-foreground">
                  <input type="checkbox" checked={selection[ref.app]?.includes(tool) ?? false}
                    onChange={() => onToggle(ref.app, tool)} />
                  <span>{toolDisplayName(tool, zh)}</span>
                  <span className="font-mono text-2xs text-muted-foreground">{tool}</span>
                  {meta?.write && <span className="rounded bg-muted px-1.5 py-0.5 text-2xs text-warning">{zh ? '写操作' : 'Write'}</span>}
                  {meta?.always_confirm && <span className="text-2xs text-muted-foreground">{zh ? '每次都要你确认' : 'Always needs your approval'}</span>}
                </label>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const englishAnimals: Record<SeaAnimal, string> = {
  '🐳': 'Whale', '🐙': 'Octopus', '🐬': 'Dolphin', '🪼': 'Jellyfish',
  '🦈': 'Shark', '🦀': 'Crab', '🦦': 'Otter', '🐢': 'Turtle',
};
const animals = Object.keys(seaAnimals) as SeaAnimal[];

// A single tab stop for the whole picker. Native radio keys handle left/right.
function AvatarChoices({ zh, value, onChange }: {
  zh: boolean;
  value: SeaAnimal;
  onChange: (animal: SeaAnimal) => void;
}) {
  const choices = useRef<(HTMLInputElement | null)[]>([]);
  return (
    <fieldset className="space-y-2">
      <legend>{zh ? '海洋头像' : 'Ocean avatar'}</legend>
      <div className="grid grid-cols-4 gap-2">
        {animals.map((animal, index) => (
          <label key={animal} className="group relative cursor-pointer">
            <input type="radio" name="avatar" value={animal} checked={animal === value}
              className="peer sr-only" ref={(el) => { choices.current[index] = el; }}
              onChange={() => onChange(animal)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const next = (index + (e.key === 'ArrowUp' ? -4 : 4) + animals.length) % animals.length;
                choices.current[next]?.focus();
                onChange(animals[next]);
              }} />
            <span className="flex flex-col items-center justify-center gap-1 rounded-lg border border-border py-1.5 text-[length:calc(11.5px*var(--vc-font-scale,1))] hover:bg-accent/60 peer-checked:border-link peer-checked:bg-[var(--vc-sidebar-accent)] peer-checked:text-link peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              <span aria-hidden><BotAvatar bot={{ avatar: animal }} size={40}
                className="motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5" /></span>
              {zh ? seaAnimals[animal] : englishAnimals[animal]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface BotCreatorModalProps {
  open: boolean;
  bots?: BotSummary[];
  templates: BotTemplate[];
  controller?: CloudBotBridgeController;
  onClose: () => void;
  onRefreshTemplates?: () => Promise<void> | void;
  onCreate: (input: CreateBotParams) => Promise<BotSummary>;
  onImportSpec?: (rawJson: string, includeChats?: boolean) => Promise<BotSummary>;
  onImportShareCode?: (code: string, includeChats?: boolean) => Promise<BotSummary>;
  onImportGrokLink?: (link: string) => Promise<BotSummary>;
  onOpenCursorConnect?: () => void;
  /** 打开应用连接弹窗：模板里的插件尚未连接时，创建页据此提供「现在连接」入口。 */
  onOpenApps?: () => void;
}

export function BotCreatorModal({
  open,
  bots = [],
  templates,
  controller,
  onClose,
  onRefreshTemplates,
  onCreate,
  onImportSpec,
  onImportShareCode,
  onImportGrokLink,
  onOpenCursorConnect,
  onOpenApps,
}: BotCreatorModalProps) {
  const zh = useI18n().language.startsWith('zh');
  const nameInput = useRef<HTMLInputElement>(null);
  const grokPreviewButton = useRef<HTMLButtonElement>(null);
  const sharePreviewButton = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<SeaAnimal>();
  const [templateId, setTemplateId] = useState('');
  const template = templates.find((tpl) => tpl.template_id === templateId);
  const avatar = selectedAvatar ?? suggestAvatar(bots);
  const canImport = !!((controller && onImportGrokLink) || onImportShareCode || onImportSpec);
  const [instructions, setInstructions] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [specJson, setSpecJson] = useState('');
  const [includeSpecChats, setIncludeSpecChats] = useState(true);
  const [shareCode, setShareCode] = useState('');
  const [sharePreview, setSharePreview] = useState<BotSharePreviewInfo | null>(null);
  const [includeShareChats, setIncludeShareChats] = useState(true);
  const [grokLink, setGrokLink] = useState('');
  const [grokPreview, setGrokPreview] = useState<GrokLinkPreviewInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 模板/导入的插件声明：目录（取标题、工具是否写操作）与已连接插件（决定能否自动授权）。
  const [catalogApps, setCatalogApps] = useState<CatalogApp[]>([]);
  const [connections, setConnections] = useState<AppConnection[]>([]);
  // 模板创建：带插件的模板先展开勾选，确认后才创建；自定义表单选中模板时复用同一份勾选。
  const [pendingTpl, setPendingTpl] = useState<BotTemplate | null>(null);
  const [tplSel, setTplSel] = useState<PluginSelection>({});
  // 导入：spec 文件与分享码各自一份勾选，默认不勾任何工具（导入永不自动授权）。
  const [specSel, setSpecSel] = useState<PluginSelection>({});
  const [shareSel, setShareSel] = useState<PluginSelection>({});

  useEffect(() => {
    if (!open || !controller) return;
    let current = true;
    void Promise.allSettled([
      integrationsApi.listAppsCatalog(controller.api),
      integrationsApi.listEcosystemConnections(controller.api),
    ]).then(([catalog, list]) => {
      if (!current) return;
      setCatalogApps(catalog.status === 'fulfilled' && Array.isArray(catalog.value?.apps) ? catalog.value.apps : []);
      setConnections(list.status === 'fulfilled' && Array.isArray(list.value?.connections) ? list.value.connections : []);
    });
    return () => { current = false; };
  }, [open, controller]);
  const pluginCatalog = useMemo(() => new Map(catalogApps.filter((a) => a.kind === 'plugin').map((a) => [a.slug, a])), [catalogApps]);
  // 插件可能挂靠宿主应用（github → github-mcp）：宿主连接上了就算可用。
  const connectedSlugs = useMemo(() => {
    const out = new Set<string>();
    for (const a of catalogApps) {
      if (a.kind !== 'plugin') continue;
      const host = a.attach_to || a.slug;
      if (connections.some((c) => c.slug === host)) out.add(a.slug);
    }
    return out;
  }, [catalogApps, connections]);

  const specPreview = useMemo(() => {
    const trimmed = specJson.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed) as {
        name?: string;
        avatar?: string;
        role?: string;
        description?: string;
        instructions?: string;
        skills?: unknown[];
        memories?: unknown[];
        vcoder_chats?: Array<{ messages?: unknown[] }>;
      };
      if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string' || !parsed.name.trim()) return null;
      const chatMsgs = Array.isArray(parsed.vcoder_chats)
        ? parsed.vcoder_chats.reduce(
            (sum, s) => sum + (Array.isArray(s?.messages) ? s.messages.length : 0),
            0,
          )
        : 0;
      return {
        name: parsed.name,
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '',
        role: typeof parsed.role === 'string' ? parsed.role : 'general',
        summary: [parsed.description, parsed.instructions].find((text) => typeof text === 'string' && text.trim()) || '',
        skillsCount: Array.isArray(parsed.skills) ? parsed.skills.length : 0,
        memoriesCount: Array.isArray(parsed.memories) ? parsed.memories.length : 0,
        chatMsgs,
        raw: parsed as unknown,
      };
    } catch {
      return null;
    }
  }, [specJson]);
  const specPlugins = useMemo(() => parseSpecPlugins(specPreview?.raw), [specPreview]);
  const sharePlugins = useMemo(() => parseSpecPlugins(sharePreview?.package), [sharePreview]);

  useEffect(() => {
    if (open) {
      setErr(null);
      void onRefreshTemplates?.();
    }
  }, [open, onRefreshTemplates]);

  if (!open) return null;

  const previewOnEnter = (event: React.KeyboardEvent<HTMLInputElement>, button: HTMLButtonElement | null) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !button) return;
    event.preventDefault();
    if (!event.repeat) button.click();
  };

  const handleQuickTemplate = async (tpl: BotTemplate) => {
    if (tpl.plugins?.length) {
      // 声明了插件的模板先让用户看清会用哪些工具（默认全选、可取消），确认后再创建。
      setPendingTpl(tpl);
      setTplSel(selectAllPlugins(tpl.plugins));
      return;
    }
    await createFromTemplate(tpl, undefined);
  };

  const createFromTemplate = async (tpl: BotTemplate, plugins: BotPluginRef[] | undefined) => {
    setErr(null);
    setBusy(true);
    try {
      await onCreate({
        template_id: tpl.template_id,
        plugins,
      });
      setPendingTpl(null);
      onClose();
    } catch (e) {
      setErr(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  // 导入接口从不自动授权插件；这里只按用户逐项勾选的结果写授权，勾选的 allow、该插件其余声明工具 deny。
  const grantImportedPlugins = async (botId: string, plugins: BotPluginRef[], sel: PluginSelection) => {
    if (!controller) return;
    for (const ref of selectedPlugins(plugins, sel)) {
      const host = pluginCatalog.get(ref.app)?.attach_to || ref.app;
      const conn = connections.find((c) => c.slug === host);
      if (!conn) continue;
      await botsApi.saveBotGrant(controller.api, botId, {
        connection_id: conn.connection_id,
        enabled: true,
        tool_perms: confirmedToolPerms(ref.tools ?? [], pluginCatalog.get(ref.app)?.tools),
      });
    }
  };

  const handleCustomCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setErr(zh ? '请填写同事名称' : 'Enter a teammate name.');
      nameInput.current?.focus();
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      await onCreate({
        template_id: template?.template_id,
        name: name.trim(),
        avatar,
        instructions: template ? undefined : instructions.trim(),
        is_primary: template?.default_primary || isPrimary,
        plugins: template?.plugins?.length ? selectedPlugins(template.plugins, tplSel) : undefined,
      });
      setName('');
      setTemplateId('');
      setSelectedAvatar(undefined);
      setIsPrimary(false);
      setInstructions('');
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent initialFocus={nameInput} showCloseButton={false}
        className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-[480px] [&_input:focus-visible]:ring-2 [&_select:focus-visible]:ring-2 [&_textarea:focus-visible]:ring-2 [&_:focus-visible]:ring-ring">
        <DialogTitle className="flex h-14 shrink-0 items-center gap-2 px-5 pr-12 text-lg font-semibold">
          <UserPlus className="size-4 text-muted-foreground" />
          {zh ? '添加 AI 同事' : 'Add AI teammate'}
        </DialogTitle>
        <DialogClose render={<Button type="button" size="icon-sm" variant="ghost" className="absolute top-3.5 right-3" />}
          aria-label={zh ? '关闭' : 'Close'}><X /></DialogClose>
        <DialogDescription className="sr-only">
          {zh ? '选择头像和岗位，或从模板、分享码和文件导入同事。' : 'Choose an avatar and role, use a template or import a teammate.'}
        </DialogDescription>
        <Tabs defaultValue="create" onValueChange={() => setErr(null)} className="min-h-0 gap-0">
          <TabsList aria-label={zh ? '添加方式' : 'How to add a teammate'} className="mx-5 mb-3 w-auto shrink-0 self-stretch">
            <TabsTrigger value="create" className="text-sm">{zh ? '自定义' : 'Custom'}</TabsTrigger>
            {templates.length > 0 && <TabsTrigger value="templates" className="text-sm">{zh ? '岗位模板' : 'Templates'}</TabsTrigger>}
            {canImport && <TabsTrigger value="import" className="text-sm">{zh ? '导入' : 'Import'}</TabsTrigger>}
          </TabsList>
          {err && (
            <div role="alert" className="mx-5 mb-3 max-h-24 shrink-0 overflow-y-auto rounded-lg wrap-anywhere bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground">
              {err}
            </div>
          )}

          <TabsContent value="create" className="min-h-0 overflow-y-auto px-5">
            <form onSubmit={(event) => void handleCustomCreate(event)} className="space-y-3 text-sm">
              <AvatarChoices zh={zh} value={avatar} onChange={setSelectedAvatar} />
              <label className="block space-y-1.5">
                <span>{zh ? '名字' : 'Name'}</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => { setName(event.target.value); setErr(null); }}
                  placeholder={zh ? '给新同事起个名字' : 'Name your teammate'}
                  autoComplete="off"
                  ref={nameInput}
                  aria-required="true"
                  aria-invalid={!!err && !name.trim()}
                  className="block h-9 w-full rounded-lg border border-input bg-background px-3 text-[length:calc(13px*var(--vc-font-scale,1))]"
                />
              </label>
              {templates.length > 0 && (
                <label className="block space-y-1.5">
                  <span>{zh ? '岗位' : 'Role'}</span>
                  <select
                    value={template?.template_id ?? ''}
                    onChange={(event) => {
                      setTemplateId(event.target.value);
                      const next = templates.find((tpl) => tpl.template_id === event.target.value);
                      setTplSel(next?.plugins?.length ? selectAllPlugins(next.plugins) : {});
                    }}
                    className="block h-9 w-full rounded-lg border border-input bg-background px-2 text-[length:calc(13px*var(--vc-font-scale,1))]"
                  >
                    <option value="">{zh ? '自定义岗位' : 'Custom role'}</option>
                    {templates.map((tpl) => (
                      <option key={tpl.template_id} value={tpl.template_id}>{tpl.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {template ? (
                <>
                  <p className="text-xs leading-relaxed text-muted-foreground">{template.tagline || template.instructions}</p>
                  {!!template.plugins?.length && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-foreground">
                        {zh ? '这个岗位会用到的插件工具（默认全选，可取消；写操作每次都要你确认）' : 'Plugin tools this role uses (all selected by default; write tools always need your approval)'}
                      </p>
                      <PluginToolList zh={zh} plugins={template.plugins} selection={tplSel} connectedSlugs={connectedSlugs}
                        catalog={pluginCatalog} onToggle={(app, tool) => setTplSel((s) => togglePluginTool(s, app, tool))} onOpenApps={onOpenApps} />
                    </div>
                  )}
                </>
              ) : (
                <label className="block space-y-1.5">
                  <span>{zh ? '岗位职责' : 'Responsibilities'}</span>
                  <textarea
                    value={instructions}
                    onChange={(event) => setInstructions(event.target.value)}
                    rows={3}
                    placeholder={zh ? '例如，判断构建失败是否影响发布，说明依据和待核实项，禁止修改生产配置。' : 'Assess whether a failed build blocks release. Include evidence and unknowns. Leave production settings untouched.'}
                    className="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-[length:calc(13px*var(--vc-font-scale,1))]"
                  />
                </label>
              )}
              <label className="flex items-center gap-2 text-muted-foreground">
                <input
                  type="checkbox"
                  checked={template?.default_primary || isPrimary}
                  disabled={template?.default_primary}
                  onChange={(event) => setIsPrimary(event.target.checked)}
                />
                {zh ? '设为首席同事并置顶' : 'Make this the lead teammate and pin to top'}
              </label>
              <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-popover py-3.5">
                <Button type="button" size="sm" variant="ghost" onClick={onClose}>{zh ? '取消' : 'Cancel'}</Button>
                <Button type="submit" size="sm" disabled={busy}>{zh ? '添加同事' : 'Add teammate'}</Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="templates" className="min-h-0 overflow-y-auto px-3 pb-3">
            <p className="px-2 pb-1.5 text-xs text-muted-foreground">{zh ? '选择岗位，按模板直接添加同事' : 'Choose a template to add a teammate immediately.'}</p>
            {templates.map((tpl) => (
              <button
                key={tpl.template_id}
                type="button"
                disabled={busy}
                onClick={() => void handleQuickTemplate(tpl)}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden><BotAvatar bot={tpl} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[length:calc(13px*var(--vc-font-scale,1))] font-medium">{tpl.name}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">
                    {tpl.tagline || botRoleLabel(tpl, zh)}
                    {!!tpl.plugins?.length && (zh ? ` · 会用到 ${tpl.plugins.length} 个插件` : ` · uses ${tpl.plugins.length} plugin${tpl.plugins.length === 1 ? '' : 's'}`)}
                  </span>
                </span>
              </button>
            ))}
            {pendingTpl?.plugins?.length && (
              <div className="mx-1 mt-2 space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
                <p className="text-sm font-medium text-foreground">
                  {zh ? `添加「${pendingTpl.name}」并授权以下插件工具` : `Add ${pendingTpl.name} and grant these plugin tools`}
                </p>
                <PluginToolList zh={zh} plugins={pendingTpl.plugins} selection={tplSel} connectedSlugs={connectedSlugs}
                  catalog={pluginCatalog} onToggle={(app, tool) => setTplSel((s) => togglePluginTool(s, app, tool))} onOpenApps={onOpenApps} />
                <p className="text-xs text-muted-foreground">
                  {zh ? '点「添加」即视为同意授权勾选的工具；尚未连接的插件不会授权，连接后再在同事详情里授权。' : 'Adding grants the checked tools. Plugins you have not connected yet are granted later from the teammate details.'}
                </p>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPendingTpl(null)}>{zh ? '取消' : 'Cancel'}</Button>
                  <Button type="button" size="sm" disabled={busy} onClick={() => void createFromTemplate(pendingTpl, selectedPlugins(pendingTpl.plugins ?? [], tplSel))}>
                    {zh ? '添加同事' : 'Add teammate'}
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="import" className="min-h-0 space-y-4 overflow-y-auto px-5 pb-5">
            {controller && onImportGrokLink && (
              <div className="space-y-2.5 border-t border-border pt-4 first:border-0 first:pt-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Link2 className="size-3.5 text-primary" />
                  {zh ? '粘贴 Grok 岗位链接直接导入（支持 x.ai/bot/、grokbot://、市场链接）' : 'Import a Grok role from x.ai/bot/, grokbot:// or a marketplace link'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={grokLink}
                    aria-label={zh ? 'Grok 岗位链接' : 'Grok role link'}
                    readOnly={busy}
                    onKeyDown={(event) => previewOnEnter(event, grokPreviewButton.current)}
                    onChange={(e) => {
                      setErr(null);
                      setGrokLink(e.target.value);
                      setGrokPreview(null);
                    }}
                    placeholder={zh ? '粘贴链接' : 'Paste link'}
                    className="min-w-28 flex-1 rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    ref={grokPreviewButton}
                    disabled={busy || !grokLink.trim()}
                    onClick={async () => {
                      setErr(null);
                      setBusy(true);
                      try {
                        const prev = await integrationsApi.previewGrokImport(controller.api, grokLink.trim());
                        if (!prev?.package && !prev?.need_cursor_auth) throw new Error(zh ? '未能读取岗位预览。' : 'Could not load the role preview.');
                        setGrokPreview(prev);
                      } catch (e) {
                        setErr(errorMessageForUi(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {zh ? '解析预览' : 'Preview'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      busy ||
                      !grokLink.trim() ||
                      Boolean(grokPreview?.need_cursor_auth)
                    }
                    onClick={async () => {
                      setErr(null);
                      setBusy(true);
                      try {
                        const prev = await integrationsApi.previewGrokImport(controller.api, grokLink.trim());
                        if (prev?.need_cursor_auth) {
                          setGrokPreview(prev);
                          return;
                        }
                        await onImportGrokLink(grokLink.trim());
                        setGrokLink('');
                        setGrokPreview(null);
                        onClose();
                      } catch (e) {
                        setErr(errorMessageForUi(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {zh ? '一键导入' : 'Import'}
                  </Button>
                </div>
                {grokPreview?.need_cursor_auth && (
                  <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                    <span className="text-amber-700 dark:text-amber-300">
                      {grokPreview.message || (zh ? '请先连接你的 Cursor 账号后再导入 Grok 岗位链接' : 'Connect your Cursor account before importing this Grok role.')}
                    </span>
                    {onOpenCursorConnect && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={onOpenCursorConnect}
                      >
                        {zh ? '去连接 Cursor 账号' : 'Connect Cursor'}
                      </Button>
                    )}
                  </div>
                )}
                {grokPreview && !grokPreview.need_cursor_auth && grokPreview.package && (
                  <div role="status" className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                      <span aria-hidden><BotAvatar bot={grokPreview.package} size={24} /></span>
                      <span>{grokPreview.package.name}</span>
                      {grokPreview.card?.creator && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">
                          {zh ? '作者' : 'By'} {grokPreview.card.creator}
                        </span>
                      )}
                      <span className="text-2xs text-muted-foreground">
                        {zh ? '技能' : 'Skills'} {grokPreview.package.skills?.length ?? 0} · {zh ? '记忆' : 'Memories'}{' '}
                        {grokPreview.package.memories?.length ?? 0}
                      </span>
                    </div>
                    <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">
                      {grokPreview.package.description || grokPreview.package.instructions}
                    </p>
                  </div>
                )}
              </div>
            )}

            {onImportShareCode && (
              <div className="space-y-2.5 border-t border-border pt-4 first:border-0 first:pt-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Share2 className="size-3.5 text-primary" />
                  {zh ? '通过 8 位分享码导入同事（XXXX-XXXX）' : 'Import with an 8-character share code (XXXX-XXXX)'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={shareCode}
                    aria-label={zh ? '同事分享码' : 'Teammate share code'}
                    readOnly={busy}
                    onKeyDown={(event) => previewOnEnter(event, sharePreviewButton.current)}
                    onChange={(e) => {
                      setErr(null);
                      setShareCode(e.target.value.toUpperCase());
                      setSharePreview(null);
                    }}
                    placeholder="K7WQ-9M2P"
                    className="min-w-28 flex-1 rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-sm uppercase"
                  />
                  {controller && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      ref={sharePreviewButton}
                      disabled={busy || !shareCode.trim()}
                      onClick={async () => {
                        setErr(null);
                        setBusy(true);
                        try {
                          const prev = await botsApi.previewBotShare(controller.api, shareCode.trim());
                          if (!prev?.package) throw new Error(zh ? '未能读取岗位预览。' : 'Could not load the role preview.');
                          setSharePreview(prev);
                          setShareSel({});
                        } catch (e) {
                          setErr(errorMessageForUi(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {zh ? '预览岗位' : 'Preview'}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !shareCode.trim()}
                    onClick={async () => {
                      setErr(null);
                      setBusy(true);
                      try {
                        const created = await onImportShareCode(shareCode.trim(), includeShareChats);
                        await grantImportedPlugins(created.bot_id, sharePlugins, shareSel);
                        setShareCode('');
                        setSharePreview(null);
                        setShareSel({});
                        onClose();
                      } catch (e) {
                        setErr(errorMessageForUi(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {zh ? '一键导入' : 'Import'}
                  </Button>
                </div>
                {sharePreview && (
                  <div role="status" className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                      <span aria-hidden><BotAvatar bot={sharePreview.package} size={24} /></span>
                      <span>{sharePreview.package.name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                        {botRoleLabel(sharePreview.package, zh)}
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        {zh ? '技能' : 'Skills'} {sharePreview.package.skills?.length ?? 0} · {zh ? '记忆' : 'Memories'}{' '}
                        {sharePreview.package.memories?.length ?? 0}
                      </span>
                    </div>
                    <p className="mt-1 mb-0 line-clamp-2 text-2xs text-muted-foreground">
                      {sharePreview.package.description || sharePreview.package.instructions}
                    </p>
                    {(sharePreview.chat_messages ?? 0) > 0 && (
                      <label className="flex items-center gap-1.5 pt-1 text-2xs text-foreground">
                        <input
                          type="checkbox"
                          checked={includeShareChats}
                          onChange={(e) => setIncludeShareChats(e.target.checked)}
                        />
                        <span>{zh ? `同时导入分享者附带的 ${sharePreview.chat_messages} 条聊天记录` : `Include shared chat messages (${sharePreview.chat_messages})`}</span>
                      </label>
                    )}
                  </div>
                )}
                {sharePlugins.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-foreground">
                      {zh ? '分享的岗位声明了以下插件工具。导入不会自动授权，请逐项确认要开放的工具：' : 'This shared role declares plugin tools. Importing never grants them; confirm each tool you want to allow:'}
                    </p>
                    <PluginToolList zh={zh} plugins={sharePlugins} selection={shareSel} connectedSlugs={connectedSlugs}
                      catalog={pluginCatalog} onToggle={(app, tool) => setShareSel((s) => togglePluginTool(s, app, tool))} onOpenApps={onOpenApps} />
                  </div>
                )}
              </div>
            )}

            {onImportSpec && (
              <div className="space-y-2.5 border-t border-border pt-4 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-40 flex-1 items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Upload className="size-3.5 text-primary" />
                    {zh ? '导入声明式岗位包（兼容 vcoderbot.grok/1 / BotSpec JSON）' : 'Import a role package (vcoderbot.grok/1 or BotSpec JSON)'}
                  </div>
                  <label className="relative cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-xs text-muted-foreground focus-within:ring-2 focus-within:ring-ring hover:text-foreground">
                    {zh ? '选择 .json 文件' : 'Choose .json file'}
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      aria-disabled={busy}
                      onClick={(e) => { if (busy) e.preventDefault(); }}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        e.target.value = '';
                        setBusy(true);
                        setErr(null);
                        try {
                          setSpecJson(await f.text());
                        } catch {
                          setErr(zh ? '无法读取该文件，请重新选择。' : 'Could not read this file. Please choose another.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                </div>
                <textarea
                  value={specJson}
                  aria-label={zh ? '岗位包 JSON' : 'Role package JSON'}
                  disabled={busy}
                  onChange={(e) => { setSpecJson(e.target.value); setErr(null); }}
                  rows={3}
                  placeholder={zh ? '粘贴导出的岗位包 JSON' : 'Paste exported role package JSON'}
                  className="w-full rounded-lg border border-input bg-background p-2.5 font-mono text-2xs"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {zh ? '导入后的例行工作默认暂停，试跑验证后再开启。' : 'Imported routines start paused. Try them before enabling them.'}
                </p>
                {specPreview && (
                  <div role="status" className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                      <span aria-hidden><BotAvatar bot={specPreview} size={24} /></span>
                      <span>{specPreview.name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                        {botRoleLabel(specPreview, zh)}
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        {zh ? '技能' : 'Skills'} {specPreview.skillsCount} · {zh ? '记忆' : 'Memories'} {specPreview.memoriesCount}
                      </span>
                    </div>
                    {specPreview.summary && (
                      <p className="m-0 line-clamp-2 text-2xs text-muted-foreground">
                        {specPreview.summary}
                      </p>
                    )}
                    {specPreview.chatMsgs > 0 && (
                      <label className="flex items-center gap-1.5 pt-0.5 text-2xs text-foreground">
                        <input
                          type="checkbox"
                          checked={includeSpecChats}
                          onChange={(e) => setIncludeSpecChats(e.target.checked)}
                        />
                        <span>{zh ? `同时导入包内附带的 ${specPreview.chatMsgs} 条聊天记录` : `Include chat messages from the package (${specPreview.chatMsgs})`}</span>
                      </label>
                    )}
                  </div>
                )}
                {specPlugins.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-foreground">
                      {zh ? '这个文件声明了以下插件工具。导入不会自动授权，请逐项确认要开放的工具：' : 'This file declares plugin tools. Importing never grants them; confirm each tool you want to allow:'}
                    </p>
                    <PluginToolList zh={zh} plugins={specPlugins} selection={specSel} connectedSlugs={connectedSlugs}
                      catalog={pluginCatalog} onToggle={(app, tool) => setSpecSel((s) => togglePluginTool(s, app, tool))} onOpenApps={onOpenApps} />
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || !specJson.trim()}
                    onClick={async () => {
                      setErr(null);
                      setBusy(true);
                      try {
                        const created = await onImportSpec(specJson.trim(), includeSpecChats);
                        await grantImportedPlugins(created.bot_id, specPlugins, specSel);
                        setSpecJson('');
                        setSpecSel({});
                        onClose();
                      } catch (ie) {
                        setErr(errorMessageForUi(ie));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Upload className="mr-1 size-3.5" />
                    {zh ? '导入并创建同事' : 'Import and create teammate'}
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
