/** 桌面端右上角「云端连接」：连接状态、服务地址与登录。执行环境在输入框底栏，持久云电脑在同事详情。 */
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { CircleAlert, Cloud, LoaderCircle, RefreshCw } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription, AlertTitle } from '@vbot/ui/components/alert';
import { Field, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '@vbot/ui/components/popover';
import { Separator } from '@vbot/ui/components/separator';
import { cn } from '@vbot/ui/lib/utils';
import { useStore } from '@vbot/ui/store/useStore';
import { getRustDesktopController, type RustDesktopHostController } from '../rustDesktopBridge.ts';
import { OPEN_CONNECTION_EVENT } from './DesktopBotStatusPill.tsx';

// 状态只用颜色表达：绿=已连接，黄=连接/重连中，红=未连接或未配置。
type Tone = 'ok' | 'warn' | 'bad';
const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-success',
  warn: 'text-warning',
  bad: 'text-destructive',
};
const TONE_BG: Record<Tone, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  bad: 'bg-destructive',
};

export default function DesktopBotStatusPillLoaded() {
  const controller = getRustDesktopController();
  if (!controller) return null;
  return <DesktopBotStatusPillInner controller={controller} />;
}

function DesktopBotStatusPillInner({ controller }: { controller: RustDesktopHostController }) {
  const id = useId();
  const snap = useSyncExternalStore(
    useCallback((cb) => controller.subscribe(cb), [controller]),
    useCallback(() => controller.getSnapshot(), [controller]),
  );
  const [open, setOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(snap.cloud.config.serverUrl);
  const [draftToken, setDraftToken] = useState(snap.cloud.config.authToken);
  const [authMode, setAuthMode] = useState<'account' | 'token'>('account');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [urlInvalid, setUrlInvalid] = useState(false);
  const [saved, setSaved] = useState(false);

  const connection = snap.cloud.connectionStatus;
  const configured = Boolean(snap.cloud.config.serverUrl);
  const cloudConnected = connection === 'connected';
  const working = connection === 'connecting' || connection === 'reconnecting';
  const cloudLabel = !configured
    ? '待配置'
    : cloudConnected
      ? '已连接'
      : connection === 'connecting'
        ? '连接中'
        : connection === 'reconnecting'
          ? '正在重连'
          : '未连接';
  const tone: Tone = cloudConnected ? 'ok' : working ? 'warn' : 'bad';
  const hint = configured ? `云端${cloudLabel}` : '云端未配置，点击填写服务地址';
  const StatusIcon = working ? LoaderCircle : Cloud;
  const error = actionError || (configured && !cloudConnected ? snap.cloud.lastError : null);

  const resetDrafts = useCallback(() => {
    const config = controller.getSnapshot().cloud.config;
    setDraftUrl(config.serverUrl);
    setDraftToken(config.authToken);
    setPassword('');
    setActionError(null);
    setUrlInvalid(false);
    setSaved(false);
  }, [controller]);

  const handleOpenChange = (next: boolean) => {
    if (next) resetDrafts();
    setOpen(next);
  };

  useEffect(() => {
    const onOpen = () => {
      resetDrafts();
      setOpen(true);
    };
    window.addEventListener(OPEN_CONNECTION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CONNECTION_EVENT, onOpen);
  }, [resetDrafts]);

  const applyConnection = async (serverUrl: string, authToken: string) => {
    const state = useStore.getState();
    const changingConnection = serverUrl !== snap.cloud.config.serverUrl || authToken !== snap.cloud.config.authToken;
    const running = state.isLoading || state.sessionStatus === 'active'
      || [...state.sessionStates.values()].some((session) => session.sessionStatus === 'active');
    if (changingConnection && running) {
      setSaved(false);
      setActionError('请先停止或完成正在运行的任务，再切换服务或账号。');
      return;
    }
    setBusy(true);
    setActionError(null);
    setSaved(false);
    try {
      await controller.updateCloudConnection({ serverUrl, authToken });
      const config = controller.getSnapshot().cloud.config;
      setDraftUrl(config.serverUrl);
      setDraftToken(config.authToken);
      setPassword('');
      setSaved(true);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : '连接设置保存失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  const loginWithAccount = async (serverUrl: string): Promise<string> => {
    const httpOrigin = serverUrl.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/+$/, '');
    const resp = await fetch(`${httpOrigin}/auth/local/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const body = (await resp.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!resp.ok || !body.token) throw new Error(body.error || '用户名或密码错误');
    return body.token;
  };

  const handleSaveCloud = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const serverUrl = draftUrl.trim();
    try {
      const url = new URL(serverUrl);
      if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) throw new Error('protocol');
    } catch {
      setUrlInvalid(true);
      setActionError('请输入有效的 HTTP(S) 或 WS(S) 服务地址。');
      return;
    }
    setUrlInvalid(false);
    // 账号密码留空时只保存地址（沿用已有令牌），与「访问令牌可选」一致。
    if (authMode === 'token' || (!username.trim() && !password)) {
      void applyConnection(serverUrl, draftToken.trim());
      return;
    }
    if (!username.trim() || !password) {
      setActionError('请输入本地账号的用户名与密码。');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const token = await loginWithAccount(serverUrl);
      setBusy(false);
      await applyConnection(serverUrl, token);
    } catch (cause) {
      setBusy(false);
      setActionError(cause instanceof Error ? cause.message : '登录失败，请重试。');
    }
  };

  const tab = (mode: 'account' | 'token', label: string) => (
    <button
      type="button"
      onClick={() => setAuthMode(mode)}
      aria-pressed={authMode === mode}
      className={cn(
        'rounded-md py-1 text-xs font-medium transition-colors',
        authMode === mode ? 'bg-background text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
    </button>
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className={cn('rounded-full', TONE_TEXT[tone])} />}
        data-testid="desktop-bot-status-pill"
        data-tone={tone}
        aria-label={`云端连接：${hint}`}
        title={`云端连接：${hint}`}
      >
        <StatusIcon className={cn(working && 'motion-safe:animate-spin')} />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-90 max-w-[calc(100vw-16px)] max-h-[var(--available-height)] overflow-x-hidden overflow-y-auto p-4">
        <PopoverHeader>
          <PopoverTitle>云端连接</PopoverTitle>
          <PopoverDescription>{configured
            ? '连接远程 Agent 服务并登录账号。'
            : '填写远程 Agent 服务地址后即可开始对话。本地文件与终端仍可使用。'}</PopoverDescription>
        </PopoverHeader>
        <dl className="m-0 flex items-center justify-between gap-3 text-xs" aria-live="polite">
          <dt className="text-muted-foreground">连接状态</dt>
          <dd className="m-0 inline-flex items-center" title={cloudLabel}>
            <i className={cn('size-2 rounded-full', TONE_BG[tone])} />
            <span className="sr-only">{cloudLabel}</span>
          </dd>
        </dl>
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>需要处理</AlertTitle>
            <AlertDescription className="min-w-0 [overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        )}
        {configured && !cloudConnected && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setActionError(null); controller.cloud.connect(); }}>
            <RefreshCw data-icon="inline-start" />
            立即重连
          </Button>
        )}
        <Separator />
        <form onSubmit={(event) => void handleSaveCloud(event)} className="flex flex-col gap-3">
          <FieldGroup className="gap-3">
            <Field data-invalid={urlInvalid || undefined} data-disabled={busy || undefined}>
              <FieldLabel htmlFor={`${id}-url`}>云端服务地址</FieldLabel>
              <Input id={`${id}-url`} value={draftUrl} onChange={(event) => { setDraftUrl(event.target.value); setUrlInvalid(false); setSaved(false); }} disabled={busy} aria-invalid={urlInvalid} placeholder="https://agent.example.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </Field>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5">
              {tab('account', '账号密码登录')}
              {tab('token', '令牌连接')}
            </div>
            {authMode === 'account' ? (
              <>
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor={`${id}-user`}>用户名</FieldLabel>
                  <Input id={`${id}-user`} value={username} onChange={(event) => { setUsername(event.target.value); setSaved(false); }} disabled={busy} autoComplete="username" autoCapitalize="none" spellCheck={false} />
                </Field>
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor={`${id}-pwd`}>密码</FieldLabel>
                  <Input id={`${id}-pwd`} type="password" value={password} onChange={(event) => { setPassword(event.target.value); setSaved(false); }} disabled={busy} autoComplete="current-password" />
                </Field>
              </>
            ) : (
              <Field data-disabled={busy || undefined}>
                <FieldLabel htmlFor={`${id}-token`}>访问令牌（可选）</FieldLabel>
                <Input id={`${id}-token`} type="password" value={draftToken} onChange={(event) => { setDraftToken(event.target.value); setSaved(false); }} disabled={busy} autoComplete="off" />
              </Field>
            )}
          </FieldGroup>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs text-muted-foreground" title={snap.cloud.auth.displayName || snap.cloud.auth.userId || undefined}>
              {snap.cloud.auth.displayName || snap.cloud.auth.userId}
            </span>
            {(snap.cloud.auth.ssoEnabled || snap.cloud.auth.devLoginEnabled) && !snap.cloud.config.authToken ? (
              <Button variant="ghost" size="xs" disabled={busy} onClick={() => void controller.startDesktopSso(draftUrl)}>
                {snap.cloud.auth.devLoginEnabled ? '一键开发登录' : `${snap.cloud.auth.providerName || 'SSO'} 登录`}
              </Button>
            ) : snap.cloud.config.authToken ? (
              <Button variant="ghost" size="xs" disabled={busy} onClick={() => void applyConnection(snap.cloud.config.serverUrl, '')}>退出账号</Button>
            ) : null}
          </div>
          {saved && <p role="status" className="m-0 text-xs text-muted-foreground">已保存，连接状态见上方。</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>关闭</Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? '连接中…' : authMode === 'account' && (username.trim() || password) ? '登录并连接' : '应用设置'}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
