import { isOutgoing } from '../chat/actionReview.ts';

// Persist a single emoji so other clients and exported bots still have a usable avatar.
export const seaAnimals = {
  '🐳': '蓝鲸',
  '🐙': '章鱼',
  '🐬': '海豚',
  '🪼': '水母',
  '🦈': '鲨鱼',
  '🦀': '螃蟹',
  '🦦': '海獭',
  '🐢': '海龟',
} as const;
export type SeaAnimal = keyof typeof seaAnimals;
export interface BotIdentity {
  avatar?: string;
  role?: string;
  is_primary?: boolean;
}

// Existing hub templates use these role IDs and emoji. Resolve only at display time.
const roles = new Map<string, { label: string; english: string; legacy: string; animal: SeaAnimal }>([
  ['chief', { label: '首席助理', english: 'Chief assistant', legacy: '👑', animal: '🐳' }],
  ['swe', { label: '软件工程师', english: 'Software engineer', legacy: '🛠', animal: '🐙' }],
  ['plane', { label: '项目助理', english: 'Project assistant', legacy: '📋', animal: '🐬' }],
  ['feishu', { label: '飞书外勤管家', english: 'Feishu assistant', legacy: '📊', animal: '🪼' }],
  ['pr_review', { label: '代码评审员', english: 'Code reviewer', legacy: '🔍', animal: '🦈' }],
  ['oncall', { label: '巡检值班员', english: 'On-call monitor', legacy: '📡', animal: '🦀' }],
  ['playtest', { label: '体验测试员', english: 'Playtester', legacy: '🧭', animal: '🦦' }],
  ['committer', { label: '代码提审员', english: 'Code submitter', legacy: '⚡', animal: '🐢' }],
]);
const legacyAnimals = new Map([...roles.values()].map(({ legacy, animal }) => [legacy, animal]));

export function botRoleLabel(bot: BotIdentity, zh = true): string {
  const role = bot.role?.trim();
  if (!role || role === 'general') {
    if (bot.is_primary) return zh ? '首席助理' : 'Chief assistant';
    return zh ? 'AI 同事' : 'AI teammate';
  }
  const known = roles.get(role);
  return known ? (zh ? known.label : known.english) : role;
}

export function seaAvatar(bot: BotIdentity): SeaAnimal | undefined {
  const avatar = bot.avatar?.trim().replace(/\uFE0F/g, '');
  if (!avatar || avatar === '🤖') {
    return roles.get(bot.role ?? '')?.animal ?? (bot.is_primary ? '🐳' : '🦦');
  }
  if (Object.hasOwn(seaAnimals, avatar)) return avatar as SeaAnimal;
  if (avatar === '🐋') return '🐳';
  return legacyAnimals.get(avatar);
}

const defaults: SeaAnimal[] = ['🦦', '🐢', '🐙', '🐬', '🪼', '🦈', '🦀', '🐳'];
export function suggestAvatar(bots: BotIdentity[]): SeaAnimal {
  const used = new Set(bots.map(seaAvatar));
  return defaults.find((animal) => !used.has(animal)) ?? defaults[0];
}

export function matchesBot(bot: BotIdentity & { name: string; preview?: string }, query: string) {
  const q = query.trim().toLowerCase();
  return !q || [bot.name, bot.role, botRoleLabel(bot), botRoleLabel(bot, false), bot.preview].some((field) => field?.toLowerCase().includes(q));
}

type TeamMember = {
  session_id: string;
  turn_status?: string;
  has_pending?: boolean;
};
type PendingItem = { session_id: string; kind: string; tool_name?: string; preview?: { tool_name?: string } };

export function teammateStatus(bot: TeamMember, pending: readonly PendingItem[], unread = false, zh = true) {
  const mine = pending.filter(item => item.session_id === bot.session_id);
  const kinds = new Set(mine.map(item => item.kind));
  // The inbox distinguishes three actions that may all arrive as awaiting_action.
  const kind = kinds.size === 1 ? [...kinds][0] : kinds.size > 1 ? 'mixed' : bot.turn_status?.replace(/^awaiting_/, '');
  if (kind === 'question') return { label: zh ? '待回答' : 'Reply needed', tone: 'warning' };
  if (kind === 'takeover') return { label: zh ? '待接管' : 'Takeover', tone: 'warning' };
  if (kind === 'approval' && mine.some(isOutgoing)) return { label: zh ? '待确认' : 'Review', tone: 'warning' };
  if (kind === 'approval') return { label: zh ? '待审批' : 'Approval', tone: 'warning' };
  if (kinds.size || bot.has_pending || kind === 'action') return { label: zh ? '待处理' : 'Needs you', tone: 'warning' };
  if (bot.turn_status === 'running') return { label: zh ? '工作中' : 'Working', tone: 'running' };
  if (unread) return { label: zh ? '有进展' : 'New update', tone: 'unread' };
  return { label: zh ? '待命' : 'Available', tone: 'idle' };
}
