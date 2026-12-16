/** 云端状态取自当前连接。桌面宿主另提供账号与服务地址管理。 */
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { ChevronDown, CircleAlert, CloudCheck, CloudOff, LoaderCircle, RefreshCw } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription, AlertTitle } from '@vbot/ui/components/alert';
import { Field, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '@vbot/ui/components/popover';
import { Separator } from '@vbot/ui/components/separator';
import { cn } from '@vbot/ui/lib/utils';
import { useStore } from '@vbot/ui/store/useStore';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { getRustDesktopController } from '../rustDesktopBridge.ts';
import { getCloudBotBridge, loginUnavailable } from '../cloudBotBridge.ts';
import { OPEN_CONNECTION_EVENT } from './DesktopBotStatusPill.tsx';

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

export default function DesktopBotStatusPillInner() {
  const id = useId();
  const zh = useI18n().language.startsWith('zh');
  const controller = getRustDesktopController();
  const cloud = controller?.cloud ?? getCloudBotBridge();
  const snap = useSyncExternalStore(
    useCallback((cb) => cloud.subscribe(cb), [cloud]),
    useCallback(() => cloud.getSnapshot(), [cloud]),
  );
  const [open, setOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(snap.config.serverUrl);
  const [draftToken, setDraftToken] = useState(snap.config.authToken);
  const [authMode, setAuthMode] = useState<'account' | 'token'>('account');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [urlInvalid, setUrlInvalid] = useState(false);
  const [saved, setSaved] = useState(false);

  const connection = snap.connectionStatus;
  const configured = Boolean(snap.config.serverUrl);
  const cloudConnected = connection === 'connected';
  const signInClosed = loginUnavailable(snap.auth);
  const accountMode = snap.auth.localLoginEnabled === true && authMode === 'account';
  const working = connection === 'connecting' || connection === 'reconnecting';
  const cloudLabel = !configured
    ? (zh ? '待配置' : 'Not configured')
    : cloudConnected
      ? (zh ? '云端在线' : 'Cloud online')
      : connection === 'connecting'
        ? (zh ? '连接中' : 'Connecting')
        : connection === 'reconnecting'
          ? (zh ? '正在重连' : 'Reconnecting')
          : (zh ? '云端离线' : 'Cloud offline');
  const tone: Tone = cloudConnected ? 'ok' : working ? 'warn' : 'bad';
  const StatusIcon = working ? LoaderCircle : cloudConnected ? CloudCheck : CloudOff;
  const panelLabel = zh ? '云端连接' : 'Cloud connection';
  const error = actionError || (configured && !cloudConnected && !signInClosed ? snap.lastError : null);

  const resetDrafts = useCallback(() => {
    const config = cloud.getSnapshot().config;
    setDraftUrl(config.serverUrl);
    setDraftToken(config.authToken);
    setPassword('');
    setActionError(null);
    setUrlInvalid(false);
    setSaved(false);
  }, [cloud]);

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
    if (!controller) return;
    const state = useStore.getState();
    const changingConnection = serverUrl !== snap.config.serverUrl || authToken !== snap.config.authToken;
    const running = state.isLoading || state.sessionStatus === 'active'
      || [...state.sessionStates.values()].some((session) => session.sessionStatus === 'active');
    if (changingConnection && running) {
      setSaved(false);
      setActionError(zh ? '请先停止或完成正在运行的任务，再切换服务或账号。' : 'Finish or stop active tasks before switching servers or accounts.');
      return;
    }
    setBusy(true);
    setActionError(null);
    setSaved(false);
    try {
      await controller.updateCloudConnection({ serverUrl, authToken });
      const config = cloud.getSnapshot().config;
      setDraftUrl(config.serverUrl);
      setDraftToken(config.authToken);
      setPassword('');
      setSaved(true);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : (zh ? '连接设置保存失败，请重试。' : 'Could not save the connection. Please retry.'));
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
    const body = (await resp.json().catch(() => ({}))) as { token?: string; error?: string; message?: string };
    if (!resp.ok || !body.token) throw new Error(body.message || body.error || (zh ? '用户名或密码错误' : 'Incorrect username or password'));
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
      setActionError(zh ? '请输入有效的 HTTP(S) 或 WS(S) 服务地址。' : 'Enter a valid HTTP(S) or WS(S) server address.');
      return;
    }
    setUrlInvalid(false);
    // 账号密码留空时只保存地址（沿用已有令牌），与「访问令牌可选」一致。
    if (!accountMode || (!username.trim() && !password)) {
      const token = signInClosed && serverUrl !== snap.config.serverUrl ? '' : draftToken.trim();
      void applyConnection(serverUrl, token);
      return;
    }
    if (!username.trim() || !password) {
      setActionError(zh ? '请输入本地账号的用户名与密码。' : 'Enter your local account username and password.');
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
      setActionError(cause instanceof Error ? cause.message : (zh ? '登录失败，请重试。' : 'Sign-in failed. Please retry.'));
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
        render={<Button variant="ghost" className="h-[30px] max-w-full gap-1.5 rounded-md px-1.5 text-sm font-normal text-muted-foreground @max-[670px]/desktop-stage:w-[30px] @max-[670px]/desktop-stage:px-0" />}
        data-testid="desktop-bot-status-pill"
        data-tone={tone}
        aria-label={panelLabel + ' · ' + cloudLabel}
        title={panelLabel + ' · ' + cloudLabel}
      >
        <StatusIcon className={cn('stroke-[1.65]', TONE_TEXT[tone], working && 'motion-safe:animate-spin')} />
        <span className="truncate @max-[670px]/desktop-stage:hidden">{cloudLabel}</span>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-90 max-w-[calc(100vw-16px)] max-h-[var(--available-height)] overflow-x-hidden overflow-y-auto p-4">
        <PopoverHeader>
          <PopoverTitle className="flex items-center gap-2 text-base">
            {panelLabel}
            <span className="ml-auto inline-flex items-center gap-1.5 text-sm font-normal" aria-live="polite">
              <i className={cn('size-1.5 rounded-full', TONE_BG[tone])} />
              {cloudLabel}
            </span>
          </PopoverTitle>
          <PopoverDescription className="mt-1 leading-relaxed">
            {cloudConnected
              ? (zh ? '关闭 App 后，已接收的云端工作会继续。需要使用本机文件时，同事会等待设备上线。'
                : 'Cloud work continues when you close the app. Access to local files waits for this device to come online.')
              : signInClosed
                ? (zh ? '本环境暂未开放登录。' : 'Sign-in is currently unavailable in this environment.')
                : (zh ? '连接云端后可以查看最新进展和待办。' : 'Connect to see the latest progress and pending actions.')}
          </PopoverDescription>
        </PopoverHeader>
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{zh ? '需要处理' : 'Needs attention'}</AlertTitle>
            <AlertDescription className="min-w-0 [overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        )}
        {configured && !cloudConnected && !signInClosed && (
          <Button variant="outline" size="sm" disabled={busy || working} onClick={() => {
            setActionError(null);
            if (!controller && (snap.auth.ssoEnabled || snap.auth.devLoginEnabled) && !snap.config.authToken) cloud.loginWithSso();
            else cloud.connect();
          }}>
            <RefreshCw data-icon="inline-start" />
            {!controller && (snap.auth.ssoEnabled || snap.auth.devLoginEnabled) && !snap.config.authToken
              ? (zh ? '登录并连接' : 'Sign in') : (zh ? '立即重连' : 'Reconnect')}
          </Button>
        )}
        {controller && <>
          <Separator />
          <details open={!cloudConnected} className="group/cloud">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-1 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              {zh ? '连接设置' : 'Connection settings'}
              <ChevronDown className="ml-auto size-3.5 -rotate-90 group-open/cloud:rotate-0" />
            </summary>
            <form onSubmit={(event) => void handleSaveCloud(event)} className="mt-2 flex flex-col gap-3">
              <FieldGroup className="gap-3">
                <Field data-invalid={urlInvalid || undefined} data-disabled={busy || undefined}>
                  <FieldLabel htmlFor={`${id}-url`}>{zh ? '云端服务地址' : 'Cloud server address'}</FieldLabel>
                  <Input id={`${id}-url`} value={draftUrl} onChange={(event) => { setDraftUrl(event.target.value); setUrlInvalid(false); setSaved(false); }} disabled={busy} aria-invalid={urlInvalid} placeholder="https://agent.example.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </Field>
                {snap.auth.localLoginEnabled && (
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5">
                    {tab('account', zh ? '账号密码登录' : 'Account')}
                    {tab('token', zh ? '令牌连接' : 'Token')}
                  </div>
                )}
                {accountMode ? (
                  <>
                    <Field data-disabled={busy || undefined}>
                      <FieldLabel htmlFor={`${id}-user`}>{zh ? '用户名' : 'Username'}</FieldLabel>
                      <Input id={`${id}-user`} value={username} onChange={(event) => { setUsername(event.target.value); setSaved(false); }} disabled={busy} autoComplete="username" autoCapitalize="none" spellCheck={false} />
                    </Field>
                    <Field data-disabled={busy || undefined}>
                      <FieldLabel htmlFor={`${id}-pwd`}>{zh ? '密码' : 'Password'}</FieldLabel>
                      <Input id={`${id}-pwd`} type="password" value={password} onChange={(event) => { setPassword(event.target.value); setSaved(false); }} disabled={busy} autoComplete="current-password" />
                    </Field>
                  </>
                ) : !signInClosed && snap.auth.localLoginEnabled !== null ? (
                  <Field data-disabled={busy || undefined}>
                    <FieldLabel htmlFor={`${id}-token`}>{zh ? '访问令牌（可选）' : 'Access token (optional)'}</FieldLabel>
                    <Input id={`${id}-token`} type="password" value={draftToken} onChange={(event) => { setDraftToken(event.target.value); setSaved(false); }} disabled={busy} autoComplete="off" />
                  </Field>
                ) : null}
              </FieldGroup>
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-muted-foreground" title={snap.auth.displayName || snap.auth.userId || undefined}>
                  {snap.auth.displayName || snap.auth.userId}
                </span>
                {(snap.auth.ssoEnabled || snap.auth.devLoginEnabled) && !snap.config.authToken ? (
                  <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => void controller.startDesktopSso(draftUrl)}>
                    {snap.auth.devLoginEnabled ? (zh ? '一键开发登录' : 'Developer sign-in') : [snap.auth.providerName || 'SSO', zh ? '登录' : 'sign-in'].join(' ')}
                  </Button>
                ) : snap.config.authToken ? (
                  <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => void applyConnection(snap.config.serverUrl, '')}>{zh ? '退出账号' : 'Sign out'}</Button>
                ) : null}
              </div>
              {saved && <p role="status" className="m-0 text-xs text-muted-foreground">{zh ? '已保存，连接状态见上方。' : 'Saved. Check the connection status above.'}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>{zh ? '关闭' : 'Close'}</Button>
                <Button type="submit" size="sm" disabled={busy}>
                  {busy ? (zh ? '连接中…' : 'Connecting…') : accountMode && (username.trim() || password) ? (zh ? '登录并连接' : 'Sign in') : (zh ? '应用设置' : 'Apply')}
                </Button>
              </div>
            </form>
          </details>
        </>}
      </PopoverContent>
    </Popover>
  );
}
