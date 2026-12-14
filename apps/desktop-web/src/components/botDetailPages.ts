// 旧入口仍然指向具体内容。每页的第一个入口也是点击页签时默认展开的区域。
export const botDetailPages = [
  { label: '设定与巡检', english: 'Settings', sections: ['settings', 'routines'] },
  { label: '授权与能力', english: 'Permissions', sections: ['integrations', 'skills', 'memory'] },
  { label: '云电脑与交付物', english: 'Workspace', sections: ['deliverables'] },
] as const;

export type BotDetailTab = typeof botDetailPages[number]['sections'][number];

export function botDetailPage(tab: BotDetailTab) {
  return botDetailPages.find(({ sections }) => sections.some((section) => section === tab))!;
}

export function routineFromMessage(message: string, zh = true) {
  const seed = message.trim();
  const reminder = zh ? '无新增异常时保持静默。有重要变化时，请简明汇报。'
    : 'Stay quiet if there are no new issues. Briefly report important changes.';
  return seed ? `${seed}\n\n${reminder}` : '';
}
