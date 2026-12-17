import type { BotSchedule } from '../botClient.ts';

export type RoutineSeed = { botId: string; task: string; title: string };

export interface RoutineDraft {
  id?: string;
  botId: string;
  name: string;
  task: string;
  enabled: boolean;
  mode: 'weekly' | 'interval' | 'cron' | 'once';
  day: number;
  time: string;
  interval: string;
  cron: string;
  once: string;
  originalOnceMs?: number;
  delivery: 'chat' | 'draft' | 'custom';
  destination: string;
}

// C2 schedules carry a prompt, not a grant or an outbound delivery policy.
// Keep the instruction visible, editable and reversible without changing old prompts.
const instructions = {
  zh: {
    chat: '只在当前对话中交付结果。即使原委托要求外发，也不要向外部应用发送任何内容。',
    draft: '只在当前对话中交付结果和外发草稿。每次发送前先向我确认，未获本次确认不得发送。',
    target: '草稿收件人',
  },
  en: {
    chat: 'Deliver the result only in this chat. Do not send anything to external apps, even if the original request mentions sending.',
    draft: 'Deliver the result and an outbound draft only in this chat. Ask me before each send. Never send without my approval for that occurrence.',
    target: 'Draft recipient',
  },
};

export function deliveryNote(draft: RoutineDraft, zh: boolean): string {
  if (draft.delivery === 'custom') return '';
  const labels = zh ? instructions.zh : instructions.en;
  if (draft.delivery === 'chat') return labels.chat;
  return labels.draft + '\n' + labels.target + ' · ' + draft.destination.trim();
}

const pad = (v: number) => String(v).padStart(2, '0');
// Go's time.Duration is a signed 64-bit nanosecond count.
const maxIntervalMinutes = Math.floor((2 ** 63 - 1) / 60_000_000_000);

function localMinute(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const weekly = /^(\d{1,2}) (\d{1,2}) \* \* ([0-7])$/;

export function weeklyTime(expr?: string) {
  const match = expr?.trim().replace(/\s+/g, ' ').match(weekly);
  if (!match || +match[1] > 59 || +match[2] > 23) return null;
  return { day: Number(match[3]) % 7, time: pad(+match[2]) + ':' + pad(+match[1]) };
}

export function newRoutine(seed: RoutineSeed): RoutineDraft {
  return {
    botId: seed.botId, name: seed.title.trim(), task: seed.task.trim(), enabled: true,
    mode: 'weekly', day: 1, time: '09:00', interval: '30', cron: '', once: '',
    delivery: 'chat', destination: '',
  };
}

export function editRoutine(item: BotSchedule): RoutineDraft {
  const draft = newRoutine({ botId: item.bot_id, task: item.prompt, title: item.name });
  draft.id = item.schedule_id;
  draft.enabled = item.enabled;
  draft.delivery = 'custom';
  for (const labels of Object.values(instructions)) {
    const chat = '\n\n' + labels.chat;
    const marker = '\n\n' + labels.draft + '\n' + labels.target + ' · ';
    const i = draft.task.lastIndexOf(marker);
    if (draft.task.endsWith(chat)) {
      draft.task = draft.task.slice(0, -chat.length);
      draft.delivery = 'chat';
      break;
    }
    if (i !== -1 && !draft.task.slice(i + marker.length).includes('\n')) {
      draft.destination = draft.task.slice(i + marker.length);
      draft.task = draft.task.slice(0, i);
      draft.delivery = 'draft';
      break;
    }
  }
  if (item.cron_expr) {
    draft.cron = item.cron_expr;
    const parsed = weeklyTime(item.cron_expr);
    if (parsed) Object.assign(draft, parsed);
    else draft.mode = 'cron';
  } else if (item.interval_minutes) {
    draft.mode = 'interval';
    draft.interval = String(item.interval_minutes);
  } else if (item.once_at_ms) {
    draft.mode = 'once';
    draft.originalOnceMs = item.once_at_ms;
    draft.once = localMinute(item.once_at_ms);
  }
  return draft;
}

export function existingRoutine(seed: RoutineSeed, schedules: BotSchedule[]) {
  return schedules.find((item) => {
    if (item.bot_id !== seed.botId || item.name !== seed.title.trim()) return false;
    const draft = editRoutine(item);
    return draft.mode === 'weekly' && draft.delivery !== 'custom' && draft.task === seed.task.trim();
  });
}

/** 组装保存例行工作的请求体（SaveScheduleInput）；员工 id 走路径参数，取 draft.botId。 */
export function routinePayload(draft: RoutineDraft, zh: boolean, now = Date.now()) {
  if (!draft.botId || !draft.name.trim() || !draft.task.trim()) {
    throw new Error(zh ? '请选择同事并填写名称和工作内容。' : 'Choose a teammate and enter a name and instructions.');
  }
  if (draft.delivery === 'draft' && (!draft.destination.trim() || /[\r\n]/.test(draft.destination))) {
    throw new Error(zh ? '请填写草稿的收件人或群名。' : 'Enter the intended recipient or group.');
  }
  const input = {
    ...(draft.id && { schedule_id: draft.id }),
    name: draft.name.trim(),
    prompt: [draft.task.trim(), deliveryNote(draft, zh)].filter(Boolean).join('\n\n'),
    enabled: draft.enabled,
  };
  switch (draft.mode) {
    case 'weekly': {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time) || !Number.isInteger(draft.day) || draft.day < 0 || draft.day > 6) {
        throw new Error(zh ? '请选择每周执行的日期和时间。' : 'Choose a weekday and a time.');
      }
      const [h, m] = draft.time.split(':').map(Number);
      return { ...input, cron_expr: `${m} ${h} * * ${draft.day}` };
    }
    case 'interval': {
      const minutes = Number(draft.interval);
      if (!Number.isInteger(minutes) || minutes < 3 || minutes > maxIntervalMinutes) {
        throw new Error(zh ? '间隔至少为 3 分钟，请输入有效整数。' : 'Use a valid whole number of minutes, at least 3.');
      }
      return { ...input, interval_minutes: minutes };
    }
    case 'cron':
      if (draft.cron.trim().split(/\s+/).length !== 5) {
        throw new Error(zh ? '请输入 5 段 Cron 表达式。' : 'Enter a five-field cron expression.');
      }
      return { ...input, cron_expr: draft.cron.trim() };
    case 'once': {
      const once = draft.originalOnceMs && localMinute(draft.originalOnceMs) === draft.once
        ? draft.originalOnceMs : Date.parse(draft.once);
      if (!(once > now)) throw new Error(zh ? '请选择将来的执行时间。' : 'Choose a future date and time.');
      return { ...input, once_at_ms: once };
    }
  }
}

// A state change must not re-encode custom configuration, prompt text or locale.
// 员工 id 走路径参数（item.bot_id），请求体不再携带。
export function togglePayload(item: BotSchedule) {
  const { schedule_id, name, prompt, enabled, cron_expr, interval_minutes, once_at_ms } = item;
  return { schedule_id, name, prompt, enabled: !enabled, cron_expr, interval_minutes, once_at_ms };
}
