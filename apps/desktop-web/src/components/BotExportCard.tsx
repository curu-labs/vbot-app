import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSharedChatSession, BotSpecPackageInfo, BotSummary } from '../botClient.ts';
import type { SessionStreamResult } from '../transport/c2.ts';
import { exportDrafts, type ExportDraft } from '../chat/exportDraft.ts';
import { BotAvatar } from './BotAvatar';

interface ExportDraftInfo {
  draft_id: string;
  bot_id: string;
  share_code?: string;
  package: BotSpecPackageInfo;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 发布/撤销后广播，让对话里其它分享卡片重新读取状态（对应 bot-lite 的 SHARE_EVENT）。 */
const SHARE_EVENT = 'vbot:bot-share-changed';

/** 这个会话里每次 bot_export 生成的草稿。工具调用不进对话 store，每轮结束后从 session.stream 里读。 */
export function useExportDrafts(controller: CloudBotBridgeController, bot: BotSummary | null | undefined): ExportDraft[] {
  const session = bot?.session_id ?? '';
  const seq = bot?.last_finished_seq;
  const [res, setRes] = useState<{ session: string; drafts: ExportDraft[] }>();

  useEffect(() => {
    if (!session) return;
    let alive = true;
    controller
      .callCloudRpc<SessionStreamResult>('session.stream', { session_id: session, limit: 100 })
      .then((r) => alive && setRes({ session, drafts: exportDrafts(r.entries ?? []) }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [controller, session, seq]);

  return res?.session === session ? res.drafts : [];
}

const clamp = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
});

const CHATS_MAX = 14 << 20; // 与后端聊天记录体积上限一致

/** 聊天记录选择弹窗：按会话整段勾选，展开后可逐条取消（对应 bot-lite 的 ChatPickerModal）。内容已由服务端脱敏。 */
function ChatPicker({
  chats,
  sel,
  setSel,
  onClose,
}: {
  chats: BotSharedChatSession[];
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  onClose: () => void;
}) {
  const zh = useI18n().language.startsWith('zh');
  const all = chats.flatMap((c) => c.messages.map((m) => m.id!));
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(sel);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setSel(next);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[86vh] flex-col gap-3 rounded-xl p-4 sm:max-w-2xl">
        <DialogHeader className="pr-10">
          <DialogTitle>{zh ? '聊天记录' : 'Chat history'}</DialogTitle>
          <DialogDescription className="flex items-center gap-2">
            {zh ? `已选 ${sel.size} / ${all.length} 条` : `${sel.size} / ${all.length} selected`}
            <Button
              type="button"
              size="xs"
              variant="link"
              onClick={() => setSel(sel.size === all.length ? new Set() : new Set(all))}
            >
              {sel.size === all.length ? (zh ? '清空' : 'Clear') : zh ? '全选' : 'Select all'}
            </Button>
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto rounded-lg bg-background px-1.5 pb-3 pt-1">
          {chats.length === 0 && <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? '没有聊天记录' : 'No chat history'}</p>}
          {chats.map((c, ci) => {
            const ids = c.messages.map((m) => m.id!);
            const n = ids.filter((id) => sel.has(id)).length;
            return (
              <section key={c.id ?? ci} className="flex flex-col gap-2">
                <label className="sticky -top-1 z-10 flex cursor-pointer items-center gap-2 border-b border-border bg-background px-1 py-2 text-[length:calc(13px*var(--vc-font-scale,1))] font-semibold">
                  <input
                    type="checkbox"
                    checked={n === ids.length}
                    ref={(el) => {
                      if (el) el.indeterminate = n > 0 && n < ids.length;
                    }}
                    onChange={(e) => toggle(ids, e.target.checked)}
                  />
                  <span className="min-w-0 truncate">{c.title || (zh ? '（无标题）' : '(Untitled)')}</span>
                  <span className="ml-auto shrink-0 font-normal text-muted-foreground">
                    {n}/{ids.length}
                  </span>
                </label>
                {c.messages.map((m) => (
                  <label
                    key={m.id}
                    className={cn(
                      'grid cursor-pointer grid-cols-[1fr_16px] items-center gap-3 text-[length:calc(14px*var(--vc-font-scale,1))] transition-opacity',
                      !sel.has(m.id!) && 'opacity-35',
                    )}
                  >
                    <span
                      className={cn(
                        'max-w-[30rem] whitespace-pre-wrap break-words rounded-xl px-3 py-2',
                        m.role === 'user' ? 'justify-self-end rounded-tr-sm bg-primary/10' : 'justify-self-start rounded-tl-sm bg-muted',
                      )}
                    >
                      {m.content || (zh ? '（空消息）' : '(Empty message)')}
                    </span>
                    <input type="checkbox" checked={sel.has(m.id!)} onChange={(e) => toggle([m.id!], e.target.checked)} />
                  </label>
                ))}
              </section>
            );
          })}
        </div>
        <DialogFooter className="shrink-0">
          <Button type="button" onClick={onClose}>
            {zh ? '完成' : 'Done'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Pick = { title: string; body: string; mono?: boolean };

/** 详情弹窗：设定 / 技能 / 记忆各一行缩略，点一行看完整内容，可返回（对应 bot-lite 的 Detail）。 */
function ExportDetail({ pkg, onClose, onDownload }: { pkg: BotSpecPackageInfo; onClose: () => void; onDownload: () => void }) {
  const zh = useI18n().language.startsWith('zh');
  const [pick, setPick] = useState<Pick | null>(null);
  const skills = pkg.skills ?? [];
  const memories = pkg.memories ?? [];
  // title 为 null 时只显示正文一段（设定、记忆本身就是正文，再加标题会重复）
  const row = (p: Pick, key: string | number, title?: string | null) => (
    <button
      key={key}
      type="button"
      onClick={() => setPick(p)}
      className="flex w-full items-baseline gap-2.5 rounded-md bg-muted/50 px-2.5 py-2 text-left hover:bg-muted"
    >
      {title !== null && <span className="max-w-[40%] shrink-0 truncate text-[length:calc(13px*var(--vc-font-scale,1))] font-semibold">{title ?? p.title}</span>}
      <span className="min-w-0 flex-1 truncate text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{p.body}</span>
    </button>
  );
  const heading = (text: string) => <h4 className="m-0 mt-2 text-[length:calc(13px*var(--vc-font-scale,1))] font-semibold">{text}</h4>;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[82vh] flex-col gap-3 rounded-xl p-4 sm:max-w-xl">
        {pick ? (
          <>
            <Button type="button" variant="ghost" size="sm" className="-ml-1 self-start" onClick={() => setPick(null)}>
              <ArrowLeft data-icon="inline-start" />
              {zh ? '返回' : 'Back'}
            </Button>
            <DialogTitle className="pr-10">{pick.title}</DialogTitle>
            <div className={cn('min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-[1.65]', pick.mono && 'font-mono text-[length:calc(13px*var(--vc-font-scale,1))]')}>
              {pick.body}
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="pr-10">
              <DialogTitle>{pkg.name}</DialogTitle>
              {pkg.description && <DialogDescription>{pkg.description}</DialogDescription>}
            </DialogHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
              {pkg.instructions && (
                <>
                  {heading(zh ? '设定' : 'Instructions')}
                  {row({ title: zh ? '设定' : 'Instructions', body: pkg.instructions }, 'ins', null)}
                </>
              )}
              {heading(zh ? `技能（${skills.length}）` : `Skills (${skills.length})`)}
              {skills.length === 0 && <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? '没有技能' : 'No skills'}</p>}
              {skills.map((k, i) =>
                row({ title: k.name, body: k.body, mono: true }, i, `${k.name}${k.description ? ` — ${k.description}` : ''}`),
              )}
              {heading(zh ? `记忆（${memories.length}）` : `Memories (${memories.length})`)}
              {memories.length === 0 && <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? '没有记忆' : 'No memories'}</p>}
              {memories.map((m, i) => row({ title: zh ? '记忆' : 'Memory', body: m }, i, null))}
            </div>
          </>
        )}
        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={onDownload}>
            {zh ? '下载 JSON' : 'Download JSON'}
          </Button>
          <Button type="button" onClick={onClose}>
            {zh ? '关闭' : 'Close'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 对话里的「分享卡片」：同事跑完 export-bot-template 技能后，用 bot_export 生成去敏草稿，
 * 这里预览它并发布成 XXXX-XXXX 分享码（样式与结构对应 bot-lite 的 ExportCard）。
 * 发布时带 draft_id，分享出去的是去敏后的草稿，而不是 bot 当前的原始配置。
 */
export function BotExportCard({
  draftId,
  controller,
  bot,
  superseded = false,
}: {
  draftId: string;
  controller: CloudBotBridgeController;
  bot?: BotSummary | null;
  /** 同一个同事后来又整理了新草稿：这张卡已过期，分享请用最新那张。 */
  superseded?: boolean;
}) {
  const zh = useI18n().language.startsWith('zh');
  const [draft, setDraft] = useState<ExportDraftInfo | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [savedCode, setCode] = useState('');
  const [rev, setRev] = useState(0);
  const [withChats, setWithChats] = useState(false);
  const [picking, setPicking] = useState(false);
  const [chats, setChats] = useState<BotSharedChatSession[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set()); // 勾选的消息 id
  const [sharedChats, setSharedChats] = useState(0);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // 状态以服务端为准：别处发布/撤销后（SHARE_EVENT）重新读一次
  useEffect(() => {
    const reload = () => setRev((n) => n + 1);
    window.addEventListener(SHARE_EVENT, reload);
    return () => window.removeEventListener(SHARE_EVENT, reload);
  }, []);

  useEffect(() => {
    let alive = true;
    controller
      .callCloudRpc<ExportDraftInfo>('bot.export_draft.get', { draft_id: draftId })
      .then((d) => {
        if (!alive) return;
        setDraft(d);
        setCode(d.share_code ?? '');
      })
      .catch((e) => alive && setLoadErr(zh ? `无法加载分享预览：${errText(e)}` : `Couldn't load the share preview: ${errText(e)}`));
    return () => {
      alive = false;
    };
  }, [controller, draftId, rev]);

  // 默认不分享聊天记录；勾上才加载（服务端已脱敏），并默认全选，由用户逐条取消
  const botId = draft?.bot_id;
  useEffect(() => {
    if (!withChats || chats || !botId) return;
    let alive = true;
    controller
      .callCloudRpc<{ sessions: BotSharedChatSession[] }>('bot.chats.list', { bot_id: botId })
      .then((r) => {
        if (!alive) return;
        const list = r.sessions ?? [];
        setChats(list);
        setSel(new Set(list.flatMap((c) => c.messages.map((m) => m.id!))));
      })
      .catch((e) => {
        if (!alive) return;
        setMsg({ text: zh ? `读取聊天记录失败：${errText(e)}` : `Couldn't load chat history: ${errText(e)}`, error: true });
        setWithChats(false);
      });
    return () => {
      alive = false;
    };
  }, [controller, withChats, chats, botId]);

  const shell = 'w-full max-w-[420px] rounded-xl border border-border bg-card px-3.5 py-2.5 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground';
  if (loadErr) return <div role="alert" className={cn(shell, 'border-dashed')}>{loadErr}</div>;
  if (!draft) return <div role="status" className={shell}>{zh ? '加载预览…' : 'Loading preview…'}</div>;

  const pkg = draft.package;
  const skills = pkg.skills?.length ?? 0;
  const memories = pkg.memories?.length ?? 0;
  const code = superseded ? '' : savedCode;
  const chatBytes = (chats ?? [])
    .flatMap((c) => c.messages)
    .filter((m) => sel.has(m.id!))
    .reduce((n, m) => n + new Blob([m.content]).size, 0);
  const tooBig = chatBytes > CHATS_MAX;

  const publish = async () => {
    setBusy(true);
    setMsg(null);
    try {
      // 勾选了聊天记录就只发选中的消息 id；全部取消等于不带聊天记录（空列表 + include_chats 会被后端当作全部）
      const ids = withChats ? [...sel] : [];
      const res = await controller.callCloudRpc<{ code: string; chat_sessions?: number; chat_messages?: number }>(
        'bot.share.publish',
        { bot_id: draft.bot_id, draft_id: draft.draft_id, include_chats: ids.length > 0, message_ids: ids },
      );
      const updated = Boolean(code);
      setCode(res.code);
      setSharedChats(res.chat_messages ?? 0);
      window.dispatchEvent(new Event(SHARE_EVENT));
      setMsg({
        text: zh
          ? `${updated ? '已更新分享，分享码不变' : '已发布'}：${
              res.chat_messages ? `含 ${res.chat_sessions ?? 0} 个会话、${res.chat_messages} 条聊天记录` : '不含聊天记录'
            }`
          : `${updated ? 'Share updated, code unchanged' : 'Published'}: ${
              res.chat_messages ? `includes ${res.chat_sessions ?? 0} sessions, ${res.chat_messages} chat messages` : 'no chat history'
            }`,
      });
    } catch (e) {
      setMsg({ text: zh ? `发布失败：${errText(e)}` : `Publish failed: ${errText(e)}`, error: true });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!window.confirm(zh ? '撤销后这个分享码立即失效，再次生成会得到新码。确定撤销？' : 'This share code stops working immediately, and sharing again generates a new code. Revoke it?')) return;
    try {
      await controller.callCloudRpc('bot.share.revoke', { bot_id: draft.bot_id });
      setCode('');
      setSharedChats(0);
      window.dispatchEvent(new Event(SHARE_EVENT));
      setMsg({ text: zh ? '已撤销分享码' : 'Share code revoked' });
    } catch (e) {
      setMsg({ text: zh ? `撤销失败：${errText(e)}` : `Revoke failed: ${errText(e)}`, error: true });
    }
  };

  const copy = () => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pkg.name || 'bot'}.botspec.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 已发布且带着聊天记录时，取消勾选后仍要能「更新分享」把聊天记录撤掉
  const canPublish = !superseded && (!code || withChats || sharedChats > 0);
  const state = superseded ? (zh ? '已过期' : 'Expired') : code ? (zh ? '已发布' : 'Published') : zh ? '未发布' : 'Unpublished';

  return (
    <section
      data-slot="bot-export-card"
      aria-label={zh ? `分享 ${pkg.name}` : `Share ${pkg.name}`}
      className="flex w-full max-w-[420px] flex-col gap-2.5 rounded-xl border border-border border-t-4 border-t-primary bg-card px-4 py-3.5 text-sm leading-normal text-card-foreground"
    >
      <div className="flex items-center gap-3">
        <BotAvatar bot={bot ?? { avatar: pkg.avatar }} size={44} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="m-0 text-base font-semibold">
            {pkg.name}
            <span
              className={cn(
                'ml-1.5 rounded-full border px-2 py-px align-[2px] text-xs font-medium',
                code ? 'border-success text-success' : 'border-border text-muted-foreground',
              )}
            >
              {state}
            </span>
          </h3>
          {/* 有设定时只显示设定：description 常是同一段人设或更新前的旧稿，两段一起显示会重复 */}
          {!pkg.instructions && (
            <p className="m-0 break-words text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground" style={clamp(2)}>
              {pkg.description || (zh ? '（无简介）' : '(No description)')}
            </p>
          )}
        </div>
      </div>

      {pkg.instructions && (
        <p className="m-0 break-words" style={clamp(3)}>
          {pkg.instructions}
        </p>
      )}
      <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">
        {zh ? `技能 ${skills}　记忆 ${memories}` : `Skills ${skills}  Memories ${memories}`}
      </p>

      {superseded ? (
        <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">
          {zh ? '这张卡片已过期：同事之后又整理了新版本，分享码请在最新的卡片里查看。' : 'This card is outdated: the teammate has since prepared a newer version. Find the share code on the latest card.'}
        </p>
      ) : (
        <>
          {code && (
            <div className="flex items-baseline gap-2 rounded-lg bg-muted px-2.5 py-2">
              <span className="text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? '分享码' : 'Share code'}</span>
              <b className="font-mono text-base tracking-[.08em]">{code}</b>
              <Button type="button" size="xs" variant="link" className="ml-auto" onClick={copy}>
                {copied ? (zh ? '已复制' : 'Copied') : zh ? '复制' : 'Copy'}
              </Button>
              <Button type="button" size="xs" variant="link" onClick={() => void revoke()}>
                {zh ? '撤销' : 'Revoke'}
              </Button>
            </div>
          )}
          {/* 已发布时也要能选：更新沿用原分享码，聊天记录以这次勾选为准 */}
          <div className="flex items-center justify-between gap-2 text-[length:calc(13px*var(--vc-font-scale,1))]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={withChats} onChange={(e) => setWithChats(e.target.checked)} />
              {zh ? '附上聊天记录' : 'Include chat history'}
            </label>
            {withChats && !chats && <span className="text-muted-foreground">{zh ? '加载中…' : 'Loading…'}</span>}
            {withChats && chats && (
              <Button type="button" size="xs" variant="link" onClick={() => setPicking(true)}>
                {zh ? `已选 ${sel.size} 条，查看 / 调整` : `${sel.size} selected, view / adjust`}
              </Button>
            )}
          </div>
          {!withChats && <p className="m-0 -mt-1.5 text-xs text-muted-foreground">{zh ? '发布时自动去除敏感信息，可逐条预览后再选。' : 'Sensitive information is removed automatically on publish. You can preview and pick messages one by one.'}</p>}
          {tooBig && <p role="alert" className="m-0 text-xs text-destructive">{zh ? `聊天记录超出 ${CHATS_MAX >> 20}MB 上限，请取消一些消息` : `Chat history exceeds the ${CHATS_MAX >> 20}MB limit. Deselect some messages.`}</p>}
        </>
      )}

      {msg && (
        <p role={msg.error ? 'alert' : 'status'} className={cn('m-0 text-xs', msg.error ? 'text-destructive' : 'text-muted-foreground')}>
          {msg.text}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          {zh ? '查看详情' : 'View details'}
        </Button>
        {canPublish && (
          <Button type="button" disabled={busy || tooBig || (withChats && !chats)} onClick={() => void publish()}>
            {busy ? (zh ? '发布中…' : 'Publishing…') : code ? (zh ? '更新分享' : 'Update share') : zh ? '发布' : 'Publish'}
          </Button>
        )}
      </div>

      {open && <ExportDetail pkg={pkg} onClose={() => setOpen(false)} onDownload={download} />}
      {picking && chats && <ChatPicker chats={chats} sel={sel} setSel={setSel} onClose={() => setPicking(false)} />}
    </section>
  );
}
