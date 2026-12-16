import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarClock, CalendarDays, ChevronLeft, MessageSquare, Pause, Pencil, Play, Plus, RefreshCw, Repeat2, Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { BotReminder, BotSchedule, BotSummary } from '../botClient.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { BotAvatar } from './BotAvatar.tsx';
import { ConfirmAction } from './ConfirmAction';
import {
  deliveryNote, editRoutine, existingRoutine, newRoutine, routinePayload, togglePayload, weeklyTime,
  type RoutineDraft, type RoutineSeed,
} from './routines.ts';

export type { RoutineSeed } from './routines.ts';

interface RoutinesModalProps {
  open: boolean;
  onClose: () => void;
  controller: CloudBotBridgeController;
  bots: BotSummary[];
  initial?: RoutineSeed;
  onJumpToBot: (botId: string) => void;
}

type Action =
  | { kind: 'delete' | 'run'; item: BotSchedule }
  | { kind: 'cancel_reminder'; bot: BotSummary; reminder: BotReminder };
type BotScheduleResult = { schedules: BotSchedule[]; reminders: BotReminder[] };
const field = 'flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground';
const control = 'w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';
const weekdays = [1, 2, 3, 4, 5, 6, 0];
const dayName = (day: number, zh: boolean) => zh ? '每周' + '日一二三四五六'[day] :
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day];

function cadence(item: BotSchedule, zh: boolean) {
  const weekly = weeklyTime(item.cron_expr);
  if (weekly) return dayName(weekly.day, zh) + ' ' + weekly.time + (zh ? '（服务器时间）' : ' (server time)');
  if (item.cron_expr) return 'Cron · ' + item.cron_expr;
  if (item.interval_minutes) return zh ? `每 ${item.interval_minutes} 分钟` : `Every ${item.interval_minutes} min`;
  return zh ? '仅执行一次' : 'One time';
}

function RoutineForm({ draft, onChange, bots, zh }: {
  draft: RoutineDraft;
  onChange: (value: RoutineDraft) => void;
  bots: BotSummary[];
  zh: boolean;
}) {
  const bot = bots.find((b) => b.bot_id === draft.botId);
  const patch = (value: Partial<RoutineDraft>) => onChange({ ...draft, ...value });
  const instruction = deliveryNote(draft, zh);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {bot && <BotAvatar bot={bot} size={34} />}
        {draft.id ? <span className="truncate font-medium">{bot?.name}</span> : (
          <select aria-label={zh ? '负责同事' : 'Teammate'} className={control} value={draft.botId}
            onChange={(e) => patch({ botId: e.currentTarget.value })}>
            {bots.map((b) => <option key={b.bot_id} value={b.bot_id}>{b.name}</option>)}
          </select>
        )}
      </div>
      <label className={field}>
        {zh ? '工作名称' : 'Name'}
        <Input value={draft.name} className="text-foreground" required placeholder={zh ? '例如，研发周报' : 'Weekly report'}
          onChange={(e) => patch({ name: e.currentTarget.value })} />
      </label>
      <label className={field}>
        {zh ? '工作内容' : 'Instructions'}
        <textarea className={control} rows={3} required value={draft.task}
          placeholder={zh ? '要汇总哪些内容？希望以什么格式交付？' : 'What should be done and how should it be delivered?'}
          onChange={(e) => patch({ task: e.currentTarget.value })} />
      </label>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <label className={field}>
          {zh ? '重复日期' : 'Schedule'}
          <select className={control} value={draft.mode === 'weekly' ? draft.day : draft.mode}
            onChange={(e) => {
              const mode = e.currentTarget.value;
              if (mode === 'once' || mode === 'cron' || mode === 'interval') patch({ mode });
              else patch({ mode: 'weekly', day: Number(mode) });
            }}>
            {weekdays.map((day) => <option key={day} value={day}>{dayName(day, zh)}</option>)}
            <option value="interval">{zh ? '固定间隔' : 'Interval'}</option>
            <option value="once">{zh ? '仅一次' : 'One time'}</option>
            <option value="cron">{zh ? '自定义 Cron' : 'Custom cron'}</option>
          </select>
        </label>
        {draft.mode === 'weekly' && (
          <label className={field}>
            {zh ? '执行时间 · 服务器时间' : 'Time · Server timezone'}
            <input type="time" className={control} required value={draft.time} onChange={(e) => patch({ time: e.currentTarget.value })} />
          </label>
        )}
        {draft.mode === 'once' && (
          <label className={field}>
            {zh ? '执行时间 · 本地时间' : 'Date and time · Local'}
            <input type="datetime-local" className={control} required value={draft.once} onChange={(e) => patch({ once: e.currentTarget.value })} />
          </label>
        )}
        {draft.mode === 'interval' && (
          <label className={field}>
            {zh ? '间隔分钟数（至少 3 分钟）' : 'Minutes (minimum 3)'}
            <Input type="number" required min={3} className="text-foreground" value={draft.interval} onChange={(e) => patch({ interval: e.currentTarget.value })} />
          </label>
        )}
        {draft.mode === 'cron' && (
          <label className={field}>
            {zh ? '5 段 Cron · 服务器时间' : '5 fields · Server timezone'}
            <Input required className="font-mono text-foreground" placeholder="0 9 * * 1-5" value={draft.cron}
              onChange={(e) => patch({ cron: e.currentTarget.value })} />
          </label>
        )}
      </div>
      <label className={field}>
        {zh ? '交付方式' : 'Delivery'}
        <select className={control} value={draft.delivery}
          onChange={(e) => patch({ delivery: e.currentTarget.value as RoutineDraft['delivery'] })}>
          <option value="chat">{zh ? '仅生成，在对话中交付' : 'Deliver in this chat only'}</option>
          <option value="draft">{zh ? '准备外发草稿，每次先请我确认' : 'Prepare a draft and ask before every send'}</option>
          {draft.id && <option value="custom">{zh ? '按已有指令执行' : 'Follow existing instructions'}</option>}
        </select>
      </label>
      {draft.delivery === 'draft' && (
        <label className={field}>
          {zh ? '草稿收件人或群名' : 'Draft recipient or group'}
          <Input required value={draft.destination} className="text-foreground" placeholder={zh ? '例如，飞书研发群' : 'Team channel'}
            onChange={(e) => patch({ destination: e.currentTarget.value })} />
        </label>
      )}
      <div className="space-y-1.5 text-sm leading-relaxed text-muted-foreground">
        {instruction && <div className="whitespace-pre-wrap wrap-anywhere">{instruction}</div>}
        <p>{zh ? '交付方式会写入工作指令，不改变现有授权或必审规则。' : 'Delivery instructions do not change app permissions or approval rules.'}</p>
      </div>
      <div className="flex items-start gap-2 rounded-lg bg-primary/10 px-3 py-2.5 text-sm leading-relaxed">
        <CalendarDays className="mt-px size-4 shrink-0 text-link" />
        {!draft.enabled ? (zh ? '这项工作已暂停，保存后仍需手动恢复。' : 'This routine will stay paused until you resume it.')
          : (zh ? '保存后可查看下次执行时间，按本地时区显示。' : 'The next run will be shown in local time after the server confirms the schedule.')}
      </div>
    </div>
  );
}

export function RoutinesModal({ open, ...props }: RoutinesModalProps) {
  return open ? <RoutinesDialog {...props} /> : null;
}

function RoutinesDialog({ onClose, controller, bots, initial, onJumpToBot }: Omit<RoutinesModalProps, 'open'>) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const [draft, setDraft] = useState<RoutineDraft | null>(() => initial ? newRoutine(initial) : null);
  const [fromConversation, setFromConversation] = useState(!!initial);
  const [results, setResults] = useState<Record<string, BotScheduleResult | null>>({});
  const [revision, setRevision] = useState(0);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const seed = useRef(initial);
  const roster = JSON.stringify(bots.map((b) => b.bot_id).sort());
  const format = new Intl.DateTimeFormat(language, {
    month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  });
  const next = (item: BotSchedule) => item.enabled && item.next_run_ms > 0
    ? (zh ? '下次执行　' : 'Next run  ') + format.format(item.next_run_ms) : '';

  useEffect(() => {
    let current = true;
    setResults({});
    for (const id of JSON.parse(roster) as string[]) {
      void controller.callCloudRpc<{ schedules: BotSchedule[]; reminders?: BotReminder[] }>('bot.schedules.list', { bot_id: id })
        .then((res) => {
          if (!current) return;
          if (!Array.isArray(res?.schedules)) throw new Error('Missing schedule list');
          if (seed.current?.botId === id) {
            const existing = existingRoutine(seed.current, res.schedules);
            if (existing) setDraft(editRoutine(existing));
            seed.current = undefined;
          }
          const reminders = Array.isArray(res.reminders) ? res.reminders : [];
          setResults((prev) => ({ ...prev, [id]: { schedules: res.schedules, reminders } }));
        })
        .catch(() => {
          if (current) setResults((prev) => ({ ...prev, [id]: null }));
        });
    }
    return () => { current = false; };
  }, [controller, roster, revision]);

  useEffect(() => controller.onSessionEvent((evt) => {
    if (evt.kind === 'reminder_set' || evt.kind === 'messages_cancelled' || evt.kind === 'approval_resolved') {
      setRevision((n) => n + 1);
    }
  }), [controller]);

  const pending = bots.some((b) => results[b.bot_id] === undefined);
  const failed = bots.filter((b) => results[b.bot_id] === null);
  const items = bots.flatMap((bot) => (results[bot.bot_id]?.schedules ?? []).map((item) => ({ bot, item })))
    .sort((a, b) => Number(b.item.enabled) - Number(a.item.enabled) || a.item.next_run_ms - b.item.next_run_ms);
  const reminderItems = bots.flatMap((bot) => (results[bot.bot_id]?.reminders ?? []).map((reminder) => ({ bot, reminder })))
    .sort((a, b) => a.reminder.deliver_at_ms - b.reminder.deliver_at_ms);

  const edit = (value: RoutineDraft | null) => {
    setDraft(value);
    if (!value) setFromConversation(false);
    seed.current = undefined;
    setStatus('');
    setError('');
  };

  const mutate = async (task: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    setConfirm(null);
    try {
      const message = await task();
      edit(null);
      setStatus(message);
      setRevision((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async (value: RoutineDraft | BotSchedule) => {
    const payload = 'schedule_id' in value ? togglePayload(value) : routinePayload(value, zh);
    const result = await controller.callCloudRpc<BotSchedule>('bot.schedules.save', payload);
    if (!result?.schedule_id) throw new Error(zh ? '尚未收到保存结果，请先刷新例行工作。' : 'Save not confirmed. Refresh your routines before retrying.');
    return [result.name, result.enabled ? (next(result) || (zh ? '已保存' : 'Saved')) : (zh ? '已暂停' : 'Paused')].join(' · ');
  };

  const doAction = (action: Action) => mutate(async () => {
    if (action.kind === 'cancel_reminder') {
      await controller.callCloudRpc('queue.remove', {
        session_id: action.bot.session_id,
        inbox_id: action.reminder.inbox_id,
      });
      return zh ? '已取消提醒' : 'Reminder cancelled';
    }
    const { item, kind } = action;
    const params = { bot_id: item.bot_id, schedule_id: item.schedule_id };
    if (kind === 'delete') {
      const result = await controller.callCloudRpc<{ deleted: boolean }>('bot.schedules.delete', params);
      if (!result?.deleted) throw new Error(zh ? '删除结果未确认，请刷新例行工作。' : 'Deletion unconfirmed. Refresh routines.');
      return zh ? '已删除例行工作' : 'Routine deleted';
    }
    const result = await controller.callCloudRpc<{ queued: boolean }>('bot.schedules.run_now', params);
    if (!result?.queued) throw new Error(zh ? '尚未确认是否已加入队列。' : 'Queueing has not been confirmed.');
    return zh ? '已加入同事的工作队列，请在对话中查看进展。' : 'Queued. Check progress in the conversation.';
  });

  const creating = !draft?.id;
  const canEdit = !!draft && !!results[draft.botId] && bots.some((bot) => bot.bot_id === draft.botId);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-[512px] [&>[data-slot=dialog-close]]:top-3.5 [&>[data-slot=dialog-close]]:right-3" showCloseButton={!busy}>
        <DialogTitle className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4 pr-10 text-[length:calc(15px*var(--vc-font-scale,1))] font-semibold">
          {draft ? (
            <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={zh ? '返回例行工作' : 'Back to routines'} onClick={() => edit(null)}>
              <ChevronLeft />
            </Button>
          ) : <CalendarClock className="size-4 text-muted-foreground" />}
          {!draft ? (zh ? '例行工作' : 'Routines') : !creating ? (zh ? '编辑例行工作' : 'Edit routine')
            : fromConversation && draft.mode === 'weekly' ? (zh ? '每周照此办理' : 'Repeat weekly') : (zh ? '新建例行工作' : 'New routine')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {zh ? '在云端安排同事定时处理工作。' : 'Schedule recurring work in the cloud.'}
        </DialogDescription>
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          {status && <div role="status" className="mb-3 rounded-lg bg-primary/10 px-3 py-2 text-xs wrap-anywhere">{status}</div>}
          {failed.length > 0 && (
            <div role="alert" className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 wrap-anywhere">{zh ? '加载失败' : 'Could not load'} · {failed.map((b) => b.name).join('、')}</span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setRevision((n) => n + 1)}>
                <RefreshCw />{zh ? '重试' : 'Retry'}
              </Button>
            </div>
          )}
          {pending && <p role="status" className="py-2 text-xs text-muted-foreground">{zh ? '正在加载…' : 'Loading…'}</p>}
          {draft ? (
            <form id="routine-editor" onSubmit={(e) => { e.preventDefault(); if (canEdit) void mutate(() => save(draft)); }}>
              <fieldset disabled={busy || (!canEdit && pending)} className="m-0 min-w-0 border-0 p-0">
                <RoutineForm draft={draft} onChange={edit} bots={bots} zh={zh} />
              </fieldset>
            </form>
          ) : (
            <>
              {!items.length && !reminderItems.length && !pending && !failed.length && (
                <div className="flex flex-col items-center gap-3 py-9 text-center text-sm text-muted-foreground">
                  <Repeat2 className="size-6" />
                  {bots.length ? (zh ? '安排同事定期整理周报、跟踪进度或巡检应用。' : 'Schedule weekly reports, project updates or routine checks.')
                    : (zh ? '添加同事后即可安排例行工作。' : 'Add a teammate before scheduling work.')}
                </div>
              )}
              {items.length > 0 && reminderItems.length > 0 && (
                <div className="mb-2 text-xs font-medium text-muted-foreground">
                  {zh ? `定时任务与例行工作 (${items.length})` : `Scheduled tasks (${items.length})`}
                </div>
              )}
              {items.map(({ bot, item }) => {
                const completedOnce = !item.enabled && !!item.once_at_ms && item.last_status === 'triggered';
                return (
                <article key={item.schedule_id} className="space-y-2.5 border-b border-border py-4 first:pt-0 last:border-0 last:pb-0">
                  <div className="flex items-center gap-3">
                    <BotAvatar bot={bot} size={32} />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-medium" title={item.name}>{item.name}</h3>
                      <div className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">{bot.name} · {cadence(item, zh)}</div>
                    </div>
                    <span className={item.enabled ? 'text-xs text-link' : 'text-xs text-muted-foreground'}>
                      {item.enabled ? (zh ? '已启用' : 'Active') : completedOnce ? (zh ? '已完成' : 'Completed') : (zh ? '已停用' : 'Inactive')}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-sm leading-relaxed wrap-anywhere text-muted-foreground">{editRoutine(item).task}</p>
                  {next(item) && <p className="text-sm">{next(item)}</p>}
                  {item.last_status && item.last_status !== 'triggered' && (
                    <p className="text-xs wrap-anywhere text-warning-subtle-foreground">{item.last_status}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => edit(editRoutine(item))}><Pencil />{zh ? '编辑' : 'Edit'}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void mutate(() => save(item))}>
                      {item.enabled ? <Pause /> : <Play />}{item.enabled ? (zh ? '暂停' : 'Pause') : (zh ? '恢复' : 'Resume')}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({ kind: 'run', item })}>{zh ? '立即执行' : 'Run now'}</Button>
                    <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={zh ? '查看对话' : 'Open chat'}
                      onClick={() => { onClose(); onJumpToBot(bot.bot_id); }}><MessageSquare /></Button>
                    <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={zh ? '删除例行工作' : 'Delete routine'}
                      onClick={() => setConfirm({ kind: 'delete', item })}><Trash2 /></Button>
                  </div>
                </article>
                );
              })}
              {reminderItems.length > 0 && (
                <section className={items.length > 0 ? 'mt-4 border-t border-border pt-4' : ''}>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Bell className="size-3.5" />
                    {zh ? `待触发的一次性提醒 (${reminderItems.length})` : `Upcoming reminders (${reminderItems.length})`}
                  </div>
                  {reminderItems.map(({ bot, reminder }) => (
                    <article key={reminder.inbox_id} className="space-y-2 border-b border-border py-3 first:pt-0 last:border-0 last:pb-0">
                      <div className="flex items-center gap-3">
                        <BotAvatar bot={bot} size={32} />
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-base font-medium">
                            {reminder.promise_to === 'user' ? (zh ? '答应你的提醒' : 'Reminder for you') : (zh ? '一次性提醒' : 'One-time reminder')}
                          </h3>
                          <div className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">
                            {bot.name} · {zh ? '仅执行一次' : 'One time'}
                          </div>
                        </div>
                        <span className="text-xs text-link">{zh ? '待触发' : 'Scheduled'}</span>
                      </div>
                      <p className="line-clamp-2 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                        {reminder.note || (zh ? '无备注' : 'No note')}
                      </p>
                      <p className="text-sm">{(zh ? '触发时间　' : 'Trigger at  ') + format.format(reminder.deliver_at_ms)}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="outline" disabled={busy}
                          onClick={() => setConfirm({ kind: 'cancel_reminder', bot, reminder })}>
                          <Trash2 />{zh ? '取消提醒' : 'Cancel reminder'}
                        </Button>
                        <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={zh ? '查看对话' : 'Open chat'}
                          onClick={() => { onClose(); onJumpToBot(bot.bot_id); }}><MessageSquare /></Button>
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
        {error && <p role="alert" className="max-h-24 overflow-auto px-5 pb-3 text-xs wrap-anywhere text-destructive">{error}</p>}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
          {draft ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => edit(null)}>{zh ? '取消' : 'Cancel'}</Button>
              <Button type="submit" form="routine-editor" disabled={busy || !canEdit}>
                {creating ? (zh ? '创建例行工作' : 'Create routine') : (zh ? '保存修改' : 'Save changes')}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" disabled={busy || pending} aria-label={zh ? '刷新' : 'Refresh'} onClick={() => setRevision((n) => n + 1)}><RefreshCw /></Button>
              <Button disabled={busy || !bots.length} onClick={() => edit(newRoutine({
                botId: (bots.find((bot) => bot.is_primary) ?? bots[0]).bot_id, title: '', task: '',
              }))}><Plus />{zh ? '新建例行工作' : 'New routine'}</Button>
            </>
          )}
        </div>
      </DialogContent>
      {confirm && (
        <ConfirmAction
          destructive={confirm.kind === 'delete' || confirm.kind === 'cancel_reminder'}
          title={confirm.kind === 'cancel_reminder'
            ? (zh ? '取消这条提醒？' : 'Cancel this reminder?')
            : confirm.kind === 'delete'
              ? (zh ? '删除这项例行工作？' : 'Delete this routine?')
              : (zh ? '现在执行一次？' : 'Run this routine now?')}
          description={confirm.kind === 'cancel_reminder'
            ? [confirm.reminder.note, format.format(confirm.reminder.deliver_at_ms)].filter(Boolean).join(' · ')
            : confirm.kind === 'delete'
              ? (zh ? `「${confirm.item.name}」将停止执行。已生成的文件会保留。` : `Stop “${confirm.item.name}”. Existing files will be kept.`)
              : (zh ? `按已有指令立即执行「${confirm.item.name}」，不改变原定时间。` : `Run “${confirm.item.name}” once without changing its schedule.`)}
          confirmLabel={confirm.kind === 'cancel_reminder'
            ? (zh ? '取消提醒' : 'Cancel reminder')
            : confirm.kind === 'delete'
              ? (zh ? '删除' : 'Delete')
              : (zh ? '立即执行' : 'Run now')}
          onConfirm={() => void doAction(confirm)} onClose={() => setConfirm(null)}
        />
      )}
    </Dialog>
  );
}
