/** 自定义 MCP 服务：添加你自己的远程 MCP（Streamable HTTP）。叠在「连接应用」之上，保存后只有你的同事能用。 */
import { useState } from 'react';
import { FlaskConical, Plus, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';
import { parseMcpPaste, toMcpSlug, type ParsedMcpEntry } from '../mcpPaste.ts';

const SLUG_RE = /^[a-z][a-z0-9_-]{0,23}$/; // 服务端会把标识截到 24 位
const MANY_TOOLS = 40;
const FORM_ID = 'custom-mcp-form';

type HeaderRow = { k: string; v: string };
type TestResult = { ok: boolean; tools: number; writes: number; message?: string };

const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface CustomMcpDialogProps {
  open: boolean;
  controller: CloudBotBridgeController;
  /** 当前同事：保存后自动授权给它；为空则只保存。 */
  bot: BotSummary | null;
  onClose: () => void;
  onSaved: () => void;
}

export function CustomMcpDialog({ open, controller, bot, onClose, onSaved }: CustomMcpDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[88vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-xl">
        {/* 表单放在 DialogContent 里面：关闭时随弹窗卸载，下次打开自然是空白 */}
        <CustomMcpForm controller={controller} bot={bot} onClose={onClose} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function CustomMcpForm({ controller, bot, onClose, onSaved }: Omit<CustomMcpDialogProps, 'open'>) {
  const [paste, setPaste] = useState('');
  const [pasteNote, setPasteNote] = useState('');
  const [pick, setPick] = useState<ParsedMcpEntry[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [authHeader, setAuthHeader] = useState('Authorization');
  const [authPrefix, setAuthPrefix] = useState('Bearer ');
  const [rows, setRows] = useState<HeaderRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TestResult | null>(null);

  const touch = () => {
    setResult(null);
    setError('');
  };

  const changeName = (v: string) => {
    touch();
    setName(v);
    if (!slugTouched) setSlug(toMcpSlug(v));
  };

  const apply = (p: ParsedMcpEntry) => {
    touch();
    setPick([]);
    setName(p.name);
    if (!slugTouched) setSlug(toMcpSlug(p.name));
    setUrl(p.url);
    // 凭据放进「访问令牌」（加密保存）；其他请求头进下面的列表（明文保存）
    const rest: HeaderRow[] = [];
    let auth = '';
    for (const [k, v] of Object.entries(p.headers)) {
      if (k.toLowerCase() === 'authorization') auth = v;
      else rest.push({ k, v });
    }
    if (auth) {
      const bearer = /^Bearer\s+/i.test(auth);
      setToken(auth.replace(/^Bearer\s+/i, ''));
      setAuthHeader('Authorization');
      setAuthPrefix(bearer ? 'Bearer ' : '');
    }
    setRows(rest);
    if (rest.length > 0) setAdvanced(true);
  };

  const onPaste = (text: string) => {
    setPaste(text);
    setPasteNote('');
    setPick([]);
    const r = parseMcpPaste(text);
    if (r.error) {
      if (text.trim()) setPasteNote(r.error);
      return;
    }
    if (r.skipped.length) setPasteNote(`已跳过：${r.skipped.join('；')}`);
    if (r.items.length === 1) apply(r.items[0]);
    else if (r.items.length > 1) setPick(r.items);
  };

  const setRow = (i: number, patch: Partial<HeaderRow>) => {
    touch();
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const problem = (needIdentity: boolean): string => {
    if (needIdentity) {
      if (!name.trim()) return '请填写显示名称';
      if (!SLUG_RE.test(slug)) return '请填写标识：小写字母、数字、_ -，以字母开头，最长 24 位（中文名称需要手动填写）';
    }
    if (!/^https?:\/\/\S+$/i.test(url.trim())) return '服务地址必须以 http:// 或 https:// 开头';
    const ks = rows.map((r) => r.k.trim()).filter(Boolean);
    if (new Set(ks.map((k) => k.toLowerCase())).size !== ks.length) return '请求头名称重复';
    const empty = rows.find((r) => r.k.trim() && !r.v.trim());
    if (empty) return `请求头 ${empty.k.trim()} 还没有填值`;
    if (token.trim() && !authHeader.trim()) return '填写了访问令牌时，需要指定放令牌的请求头名称';
    return '';
  };

  const payload = (displayName: string) => ({
    name: displayName,
    slug,
    kind: 'mcp_http',
    endpoint_url: url.trim(),
    headers: Object.fromEntries(rows.filter((r) => r.k.trim()).map((r) => [r.k.trim(), r.v.trim()])),
    ...(token.trim() ? { secret: token.trim(), auth_header: authHeader.trim(), auth_prefix: authPrefix } : {}),
  });

  const test = async () => {
    const p = problem(false);
    if (p) return setError(p);
    setError('');
    setResult(null);
    setBusy(true);
    try {
      setResult(await controller.callCloudRpc<TestResult>('ecosystem.connections.test', payload(name.trim() || 'mcp')));
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = problem(true);
    if (p) return setError(p);
    setError('');
    setBusy(true);
    try {
      // 保存时服务端会先做连通性校验，不通过不会落库
      const created = await controller.callCloudRpc<{ connection_id: string }>('ecosystem.connections.save', payload(name.trim()));
      if (created?.connection_id && bot) {
        await controller.callCloudRpc('bot.grants.save', { bot_id: bot.bot_id, connection_id: created.connection_id, enabled: true });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle>添加自定义 MCP</DialogTitle>
        <DialogDescription>
          连接你自己的远程 MCP 服务（Streamable HTTP）。只有你的同事能用，请求由控制面发出。
        </DialogDescription>
      </DialogHeader>

      <form id={FORM_ID} onSubmit={(e) => void save(e)} className="min-h-0 space-y-4 overflow-y-auto pr-1 pb-1">
        <Field data-disabled={busy || undefined}>
          <FieldLabel htmlFor="mcp-paste">粘贴配置（可选）</FieldLabel>
          <textarea
            id="mcp-paste"
            rows={3}
            value={paste}
            onChange={(e) => onPaste(e.target.value)}
            disabled={busy}
            spellCheck={false}
            placeholder={'粘贴服务地址，或 {"mcpServers": {"名字": {"url": "https://…"}}}'}
            className="w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
          />
          {pasteNote && <FieldDescription>{pasteNote}</FieldDescription>}
          {pick.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              里面有 {pick.length} 个服务，选一个填入：
              {pick.map((p) => (
                <Button key={p.name} type="button" size="xs" variant="outline" onClick={() => apply(p)}>
                  {p.name}
                </Button>
              ))}
            </div>
          )}
        </Field>

        <FieldGroup className="gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="mcp-name">显示名称</FieldLabel>
              <Input id="mcp-name" value={name} onChange={(e) => changeName(e.target.value)} disabled={busy} autoComplete="off" placeholder="如 公司知识库" />
            </Field>
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="mcp-slug">标识</FieldLabel>
              <Input
                id="mcp-slug"
                value={slug}
                onChange={(e) => {
                  touch();
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                placeholder="如 wiki"
                className="font-mono"
              />
            </Field>
          </div>
          <FieldDescription className="-mt-1.5">标识会作为工具名前缀给同事使用，保存后不要随意改动。</FieldDescription>

          <Field data-disabled={busy || undefined}>
            <FieldLabel htmlFor="mcp-url">服务地址</FieldLabel>
            <Input
              id="mcp-url"
              value={url}
              onChange={(e) => {
                touch();
                setUrl(e.target.value);
              }}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              placeholder="https://example.com/mcp"
              className="font-mono"
            />
          </Field>

          <Field data-disabled={busy || undefined}>
            <FieldLabel htmlFor="mcp-token">访问令牌（可选）</FieldLabel>
            <Input
              id="mcp-token"
              type="password"
              value={token}
              onChange={(e) => {
                touch();
                setToken(e.target.value);
              }}
              disabled={busy}
              autoComplete="new-password"
            />
            <FieldDescription>服务需要认证时填写，加密保存；无认证可留空。</FieldDescription>
          </Field>
        </FieldGroup>

        <div className="space-y-3">
          <Button type="button" variant="ghost" size="sm" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
            {advanced ? '收起高级设置' : '高级设置'}
          </Button>
          {advanced && (
            <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="grid grid-cols-[1fr_8rem] gap-3">
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor="mcp-auth-header">令牌所在的请求头</FieldLabel>
                  <Input id="mcp-auth-header" value={authHeader} onChange={(e) => { touch(); setAuthHeader(e.target.value); }} disabled={busy} autoComplete="off" spellCheck={false} />
                </Field>
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor="mcp-auth-prefix">前缀</FieldLabel>
                  <Input id="mcp-auth-prefix" value={authPrefix} onChange={(e) => { touch(); setAuthPrefix(e.target.value); }} disabled={busy} autoComplete="off" spellCheck={false} placeholder="可为空" />
                </Field>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">其他请求头</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="添加请求头" title="添加请求头" disabled={busy} onClick={() => { touch(); setRows((r) => [...r, { k: '', v: '' }]); }}>
                    <Plus />
                  </Button>
                </div>
                {rows.length === 0 ? (
                  <p className="m-0 text-xs text-muted-foreground">没有其他请求头。点右上角的加号添加。</p>
                ) : (
                  rows.map((r, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input aria-label={`请求头 ${i + 1} 名称`} placeholder="名称" value={r.k} onChange={(e) => setRow(i, { k: e.target.value })} disabled={busy} autoComplete="off" spellCheck={false} />
                      <Input aria-label={`请求头 ${i + 1} 的值`} placeholder="值" value={r.v} onChange={(e) => setRow(i, { v: e.target.value })} disabled={busy} autoComplete="off" spellCheck={false} />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`删除请求头 ${i + 1}`} disabled={busy} onClick={() => { touch(); setRows((x) => x.filter((_, j) => j !== i)); }}>
                        <X />
                      </Button>
                    </div>
                  ))
                )}
                <p className="m-0 text-xs text-muted-foreground">请求头的值在控制面是明文保存的，密钥请填在「访问令牌」里。</p>
              </div>
            </div>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        )}
        {result?.ok && (
          <p role="status" className="m-0 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
            {result.message || `连接成功，发现 ${result.tools} 个工具`}
            {result.tools > MANY_TOOLS ? '（工具较多，可能占用较多上下文）' : ''}
            {result.writes > 0 ? `；其中 ${result.writes} 个没有声明只读，同事每次调用都需要你批准` : ''}
          </p>
        )}
      </form>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          取消
        </Button>
        <Button type="button" variant="secondary" disabled={busy || !url.trim()} onClick={() => void test()}>
          <FlaskConical data-icon="inline-start" />
          测试连接
        </Button>
        <Button type="submit" form={FORM_ID} disabled={busy || !url.trim()}>
          {busy ? '处理中…' : '保存'}
        </Button>
      </DialogFooter>
    </>
  );
}
