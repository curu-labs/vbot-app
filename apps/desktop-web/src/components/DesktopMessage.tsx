import type { ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useUIHost } from '@vbot/ui/context/UIHostContext';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import useCopy from '@vbot/ui/hooks/useCopy';
import type { ChatMessage } from '@vbot/ui/types';
import type { BotSummary } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { BotAvatar } from './BotAvatar';
import { ChatDeliverable, type DeliveryControls } from './ChatDeliverable';
import { ChatAttachment } from './ChatAttachment';

interface DesktopMessageProps {
  message: ChatMessage;
  previous?: ChatMessage;
  bot: BotSummary;
  controller: CloudBotBridgeController;
  children: ReactNode;
  onOpenDetails?: () => void;
  brief?: ReactNode;
  controls: DeliveryControls;
  task?: string;
  /** 挂在这条回复下面的卡片（如分享卡片）。 */
  extra?: ReactNode;
}

const clockTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

function ReplyActions({ text }: { text: string }) {
  const zh = useI18n().language === 'zh-CN';
  const { copied, copyToClipboard } = useCopy();
  const label = copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制回复' : 'Copy response');
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => copyToClipboard(text)}
      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
    >
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} strokeWidth={1.6} aria-hidden />}
    </button>
  );
}

export function DesktopMessage({ message, previous, bot, controller, onOpenDetails, brief, controls, task, extra, children }: DesktopMessageProps) {
  const { language } = useI18n();
  const { userName } = useUIHost();
  const zh = language === 'zh-CN';
  const date = message.timestamp ? new Date(message.timestamp) : null;
  const time = date && Number.isFinite(date.getTime()) ? clockTime(date) : '';
  const newDay = date && time && (!previous || (previous.timestamp &&
    new Date(previous.timestamp).toDateString() !== date.toDateString()));
  const today = newDay && date.toDateString() === new Date().toDateString();
  const files = message.attachments?.map((item, i) => (
    <ChatAttachment key={`${item.deliverableId || item.path || item.name}-${i}`}
      item={item} botId={bot.bot_id} runnerId={bot.runner_id} controller={controller} />
  ));
  return (
    <>
      {newDay && (
        <time dateTime={message.timestamp} className="mt-2 mb-6 flex items-center justify-center gap-3 font-mono text-xs text-muted-foreground before:h-px before:w-8 before:bg-border after:h-px after:w-8 after:bg-border">
          {today && (zh ? '今天 · ' : 'Today · ')}{date.toLocaleDateString(language, { year: today ? undefined : 'numeric', month: 'short', day: 'numeric' })}
        </time>
      )}
      {message.role === 'user' ? (
        <div className="flex items-start gap-3 [&_[data-slot=user-message]]:my-0 [&_[data-slot=bubble-content]]:rounded-xl [&_[data-slot=bubble-content]]:rounded-tr-sm [&_[data-slot=bubble-content]]:py-2.5 [&_[data-slot=bubble-content]]:text-[length:calc(14px*var(--vc-font-scale,1))] [&_[data-slot=bubble-content]]:border-transparent [&_[data-slot=bubble-content]]:bg-primary/10 dark:[&_[data-slot=bubble-content]]:bg-primary/17">
          <div className="flex min-w-0 flex-1 flex-col items-end">
            {children}
            {files}
          </div>
          <span title={userName} aria-hidden className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[var(--vc-user-avatar)] text-base font-medium text-[var(--vc-user-avatar-foreground)]">
            {Array.from(userName.trim())[0]?.toUpperCase() || (zh ? '我' : 'U')}
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-3 @max-[500px]/desktop-stage:relative @max-[500px]/desktop-stage:block">
          <button type="button" title={bot.name} onClick={onOpenDetails} className="shrink-0 rounded-md hover:bg-muted @max-[500px]/desktop-stage:absolute">
            <BotAvatar bot={bot} size={34} />
          </button>
          <div className="group/reply relative min-w-0 flex-1">
            <div className="mb-1.5 flex min-h-[26px] items-center gap-2.5 text-[length:calc(13.5px*var(--vc-font-scale,1))] @max-[500px]/desktop-stage:min-h-8 @max-[500px]/desktop-stage:pl-11">
              <button type="button" onClick={onOpenDetails} className="truncate font-semibold hover:text-link">{bot.name}</button>
            </div>
            {brief}
            {message.content ? (
              <div data-slot="teammate-bubble" className="w-fit min-w-0 max-w-full rounded-xl rounded-tl-sm border border-transparent bg-muted/60 px-3.5 py-2.5 text-[length:calc(14.5px*var(--vc-font-scale,1))] leading-relaxed text-foreground">
                {children}
              </div>
            ) : children}
            {(time || (message.isComplete && message.content)) && (
              // 与用户消息同一套元信息行：气泡正下方、固定高度、悬停/聚焦淡入（用户靠右，Bot 靠左）。
              <div
                data-slot="teammate-message-meta"
                className="mt-0.5 flex h-6 items-center justify-start gap-1 pl-0.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/reply:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100"
              >
                {time && <time dateTime={message.timestamp} className="mr-0.5 font-mono text-xs whitespace-nowrap tabular-nums">{time}</time>}
                {message.isComplete && message.content && <ReplyActions text={message.content} />}
              </div>
            )}
            {files}
            {message.deliverables?.map((item) => (
              <ChatDeliverable key={item.deliverable_id} item={item} controller={controller} botId={bot.bot_id} task={task} timestamp={message.timestamp} {...controls} />
            ))}
            {extra && <div className="mt-2 flex flex-col gap-2">{extra}</div>}
          </div>
        </div>
      )}
    </>
  );
}
