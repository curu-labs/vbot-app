import { useState } from 'react';
import { CalendarClock, CheckCheck, CircleAlert, Clock3, Eye, FileSpreadsheet, FileText, ListChecks, RefreshCw, Send } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import type { AttachmentView } from '../transport/c2';
import type { Delivery } from '../chat/deliveryHistory';
import type { DeliveryHistory } from './useDeliveryHistory';
import type { RoutineSeed } from './routines';
import feishu from '../assets/apps/feishu.svg';
import cover from '../assets/report-cover.png';
import { DeliverableFile, formatFileSize } from './DeliverableFile';

export interface DeliveryControls {
  deliveries: DeliveryHistory;
  onOpenWork: () => void;
  onReview: (id: string) => void;
  onOpenRoutines: (seed: RoutineSeed) => void;
}

interface ChatDeliverableProps extends DeliveryControls {
  item: AttachmentView;
  botId: string;
  controller: CloudBotBridgeController;
  task?: string;
  timestamp?: string;
}

const statusText = {
  pending: ['待确认发送', 'Awaiting approval'],
  declined: ['已拒绝发送', 'Declined'],
  approved: ['已批准，等待回执', 'Approved, awaiting receipt'],
  verified: ['已发送', 'Sent'],
  error: ['发送报错', 'Send error'],
  unknown: ['发送结果待核实', 'Unconfirmed'],
};

export function DeliveryStatus({ row, deliveries, onReview, onOpenWork }: Pick<DeliveryControls, 'deliveries' | 'onReview' | 'onOpenWork'> & { row: Delivery }) {
  const [show, setShow] = useState(false);
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const sent = row.status === 'verified';
  const canCheck = !sent && row.status !== 'declined';
  const status = statusText[row.status][zh ? 0 : 1];
  const tone = sent ? 'text-success' : row.status === 'error' ? 'text-destructive' : 'text-warning';
  const Icon = sent ? CheckCheck : row.status === 'error' ? CircleAlert : Clock3;
  const isFeishu = /feishu|lark|飞书/i.test(row.service);
  const service = !zh && row.service === '飞书' ? 'Feishu' : row.service;
  const target = row.privateFeishu ? (zh ? '已绑定的飞书私聊' : 'Linked Feishu DM')
    : [service, row.target].filter(Boolean).join(' · ');
  return (
    <div data-slot="delivery-status" className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-4 py-3 text-[length:calc(13px*var(--vc-font-scale,1))] @max-[440px]/desktop-stage:px-2.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className={'inline-flex items-center gap-1.5 ' + tone} role="status"><Icon size={15}/>{status}</span>
        {isFeishu && <img src={feishu} alt="" className="size-[15px] shrink-0"/>}
        {target && <span className="min-w-0 truncate" title={target}>{target}</span>}
        {sent && <time className="text-xs text-muted-foreground">{new Date(row.time).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}</time>}
      </div>
      {row.status === 'pending' && row.actionId ? (
        <Button type="button" className="h-[33px] px-3.5 text-[length:calc(13px*var(--vc-font-scale,1))]" onClick={() => onReview(row.actionId!)}>
          <Send size={14}/>{zh ? '核对并发送' : 'Review and send'}
        </Button>
      ) : row.status !== 'declined' && (
        <button type="button" onClick={() => { setShow(true); if (canCheck) deliveries.refresh(); }}
          className="inline-flex h-8 items-center gap-1 rounded px-1.5 text-link hover:bg-muted">
          {sent ? (zh ? '查看回执' : 'Receipt') : (zh ? '查询结果' : 'Check result')}
        </button>
      )}
      {show && (
        <Dialog open onOpenChange={setShow}>
          <DialogContent className="gap-4 p-5 sm:max-w-[456px]">
            <DialogTitle className="flex items-center gap-2 text-[length:calc(15px*var(--vc-font-scale,1))]"><Icon className={tone} size={18}/>{status}</DialogTitle>
            <DialogDescription className="break-words">
              {sent ? (zh ? '应用已返回消息编号。' : 'The app returned a message ID.')
                : (zh ? '暂未取得可验证的发送回执。查询只会读取工作记录，不会重新发送。' : 'No verified receipt yet. Checking the activity never resends a message.')}
            </DialogDescription>
            <div className="grid gap-2 rounded-lg bg-muted p-3 text-base [overflow-wrap:anywhere]">
              {target && <span>{target}</span>}
              <time>{new Date(row.time).toLocaleString(language)}</time>
              {row.reference && <span className="select-text font-mono text-sm">{row.reference}</span>}
            </div>
            {canCheck && deliveries.failed && <p role="alert" className="text-warning">{zh ? '暂时无法读取工作记录' : 'Could not load activity'}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => { setShow(false); onOpenWork(); }}>{zh ? '工作记录' : 'Activity'}</Button>
              {canCheck && <Button disabled={deliveries.busy} onClick={deliveries.refresh}>
                <RefreshCw className={deliveries.busy ? 'animate-spin' : ''}/>{zh ? '查询回执' : 'Check receipt'}
              </Button>}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export function ChatDeliverable({ item, botId, controller, timestamp, task, ...controls }: ChatDeliverableProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const id = item.deliverable_id;
  if (item.kind !== 'deliverable' || !id) return null;
  const name = item.name || item.path?.split('/').pop() || (zh ? '交付物' : 'Deliverable');
  const title = name.replace(/\.[a-z0-9]{1,5}$/i, '');
  const pdf = item.mime_type === 'application/pdf' || /\.pdf$/i.test(name);
  const report = /报告|周报|月报|日报|年报|report/i.test(title);
  const heading = /周报|weekly/i.test(title) ? 'WEEKLY REPORT' : /月报|monthly/i.test(title) ? 'MONTHLY REPORT' : report ? 'REPORT' : 'PDF DOCUMENT';
  const details = pdf || (item.size_bytes ?? 0) > 1024 * 1024;
  const date = timestamp ? new Date(timestamp) : null;
  const Icon = /\.(?:csv|tsv|xlsx?)$/i.test(name) ? FileSpreadsheet : FileText;
  const matches = controls.deliveries.rows.filter(row => row.fileIds.includes(id));
  return (
    <div data-slot="chat-deliverable" className="mt-4 w-full max-w-[604px]">
      <div className="overflow-hidden rounded-xl border border-input bg-card text-card-foreground">
        <div className="relative">
          <DeliverableFile key={botId + id} controller={controller} id={id} name={name} downloadOnly={details}>
            {(report || pdf) && (
              <span className="@container flex aspect-[3.8] max-h-[158px] min-h-[84px] w-full flex-col items-start justify-center gap-1 bg-cover bg-[70%_center] bg-no-repeat px-[6.4%] text-[#1d3335] dark:brightness-[.83] dark:saturate-75"
                style={{ backgroundImage: 'url(' + cover + ')' }}>
                <span className="flex items-center gap-2 font-mono text-[length:calc(10.5px*var(--vc-font-scale,1))] leading-normal font-semibold tracking-[.16em] before:h-0.5 before:w-4 before:bg-current">{heading}</span>
                <span title={title} className="max-w-[64%] truncate text-[clamp(21px,5cqw,30px)] leading-[1.32] font-semibold tracking-wide">{title}</span>
                {date && Number.isFinite(date.getTime()) && (
                  <span className="font-mono text-[length:calc(12px*var(--vc-font-scale,1))]">{date.toLocaleDateString(language, { year: 'numeric', month: '2-digit', day: '2-digit' })}</span>
                )}
              </span>
            )}
            <span className="flex min-h-12 items-center gap-2.5 py-2 pr-14 pl-4 text-[length:calc(13px*var(--vc-font-scale,1))]">
              <Icon size={17} className="shrink-0 text-link"/>
              <span className="min-w-0 truncate">{name}</span>
              {typeof item.size_bytes === 'number' && item.size_bytes >= 0 && <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(item.size_bytes)}</span>}
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-sm text-link">
                <Eye size={14}/>{details ? (zh ? '详情' : 'Details') : (zh ? '预览' : 'Preview')}
              </span>
            </span>
          </DeliverableFile>
        </div>
        {matches.map(row => (
          <div key={JSON.stringify([row.turnId, row.callId])} className="border-t border-border">
            <DeliveryStatus {...controls} row={row}/>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[length:calc(12.5px*var(--vc-font-scale,1))] text-muted-foreground [&>button]:inline-flex [&>button]:h-7 [&>button]:items-center [&>button]:gap-1.5 [&>button]:rounded [&>button]:px-1 [&>button:hover]:text-link">
        <button type="button" onClick={() => controls.onOpenRoutines({ botId, title, task: task || '' })}>
          <CalendarClock size={15}/>{zh ? '每周照此办理' : 'Repeat weekly'}
        </button>
        <button type="button" onClick={controls.onOpenWork}><ListChecks size={15}/>{zh ? '查看过程' : 'Activity'}</button>
      </div>
    </div>
  );
}
