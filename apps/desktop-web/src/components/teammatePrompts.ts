// A connection count says nothing about access to a specific operation.
// Every suggestion must also work from text in the conversation alone.
const prompts: Record<string, [string, string][]> = {
  chief: [
    ['帮我给这份待办排个序，挑出需要我拍板的事。', 'Prioritize this list and flag decisions I need to make.'],
    ['根据这段会议记录，拟一条给团队的进展简报。', 'Draft a team update from these meeting notes.'],
  ],
  swe: [
    ['根据这段报错，帮我缩小排查范围。', 'Help me narrow down the cause of this error.'],
    ['看看这段代码，哪些情况值得补测试？', 'Which cases would you test for this code snippet?'],
  ],
  plane: [
    ['对照这份计划和纪要，哪些事可能延期？', 'Compare this plan with these notes. What might slip?'],
    ['把这段反馈整理成工作项草稿，先别提交。', 'Draft a work item from this feedback. Don’t submit it.'],
  ],
  feishu: [
    ['我贴一段群聊，帮我挑出需要我回复的事并拟答。', 'I’ll paste a group chat. Flag what needs my reply and draft responses.'],
    ['把这段通知改得简短些，保留截止时间。', 'Shorten this notice and keep the deadline.'],
  ],
  pr_review: [
    ['看看这段代码差异，哪些改动容易引起回归？', 'Check this diff for potential regressions.'],
    ['帮我把这段评审意见改得具体一些。', 'Make this review feedback more actionable.'],
  ],
  oncall: [
    ['把这几条告警去重，按影响范围排序。', 'Group these duplicate alerts and rank them by impact.'],
    ['从这段日志看，故障还在持续吗？', 'Does this log excerpt suggest the incident is ongoing?'],
  ],
  playtest: [
    ['为新用户首次体验设计一组测试用例。', 'Plan test cases for first-time users.'],
    ['根据这段更新说明，列出需要回归的关键流程。', 'List key flows to retest based on these release notes.'],
  ],
  committer: [
    ['看看这份检查结果，合入前还缺哪些证据？', 'What evidence is missing from these checks before we merge?'],
    ['帮我找出这份发布计划里难以回滚的步骤。', 'Flag steps in this release plan that are hard to roll back.'],
  ],
  '内容运营': [
    ['根据这段变更记录写一份产品发布说明。', 'Draft release notes from this change log.'],
    ['帮我拟三个适合新用户的选题。', 'Suggest three topics for new users.'],
  ],
  '知识管理员': [
    ['把这份会议记录整理成决议和待办。', 'Turn these meeting notes into decisions and tasks.'],
    ['根据这份材料，整理一份新成员入门指南。', 'Draft a starter guide from this material.'],
  ],
  general: [
    ['把这段话改写成一条简短的团队通知。', 'Turn this text into a short team announcement.'],
    ['帮我比较这两个方案的利弊。', 'Help me weigh the trade-offs between these two options.'],
  ],
};

export function teammatePrompts(role: string, primary: boolean, zh: boolean): string[] {
  const key = Object.hasOwn(prompts, role) ? role : primary ? 'chief' : 'general';
  return prompts[key].map(pair => pair[zh ? 0 : 1]);
}
