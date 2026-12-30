import type { PendingActionView } from '../transport/c2.ts';

type Args = Record<string, unknown>;
type Field = { key: string; value: unknown; group?: string };
type EditableField = Field & { text: string; encoded?: boolean };
export type ReviewAttachment = { id?: string; name: string };

const destinations = ['to', 'channel', 'recipient', 'recipients', 'receive_id', 'chat_id', 'target_id', 'channel_id', 'user_id', 'email'];
const files = new Set(['attachment', 'attachments', 'file', 'files', 'deliverable_id', 'deliverable_ids']);
const isRecord = (value: unknown): value is Args => !!value && typeof value === 'object' && !Array.isArray(value);

type ActionName = { kind: string; tool_name?: string; preview?: { kind?: string; tool_name?: string } };

function operation(item: ActionName) {
  return (item.preview?.tool_name || item.tool_name || '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
}

export function isOutgoing(item: ActionName) {
  return item.kind === 'approval' && /(^|[._-])(notify_feishu|send_message|post_message|send_mail|send_email|im_v1_message_create|im_v1_message_reply)$/.test(operation(item));
}

export function isComment(item: PendingActionView) {
  if (item.kind !== 'approval') return false;
  const op = operation(item);
  return /(^|[._-])pr_comment$/.test(op) ||
    (/(^|[._-])comment$/.test(op) && (item.arguments?.pr != null || item.arguments?.pr_number != null));
}

export type ScheduleActionKind = 'create' | 'update' | 'delete';
export type SkillActionKind = 'save' | 'delete';

export function scheduleActionKind(item: ActionName | null | undefined): ScheduleActionKind | null {
  if (!item || item.kind !== 'approval') return null;
  const kind = item.preview?.kind;
  if (kind === 'schedule_create') return 'create';
  if (kind === 'schedule_update') return 'update';
  if (kind === 'schedule_delete') return 'delete';
  const op = operation(item);
  if (op === 'schedule_create') return 'create';
  if (op === 'schedule_update') return 'update';
  if (op === 'schedule_delete') return 'delete';
  return null;
}

export function isScheduleCreate(item: ActionName) {
  return scheduleActionKind(item) === 'create';
}

export function skillActionKind(item: ActionName | null | undefined): SkillActionKind | null {
  if (!item || item.kind !== 'approval') return null;
  const kind = item.preview?.kind;
  if (kind === 'skill_save') return 'save';
  if (kind === 'skill_delete') return 'delete';
  const op = operation(item);
  if (op === 'skill_save') return 'save';
  if (op === 'skill_delete') return 'delete';
  return null;
}

export function isPrResolveThread(item: ActionName | null | undefined): boolean {
  if (!item || item.kind !== 'approval') return false;
  return operation(item) === 'pr_resolve_thread';
}

/** 声明式插件的写操作审批（preview.kind=plugin_call）。工具名保持原名，pr_comment 等仍走 isComment 同一张卡。 */
export function isPluginCall(item: ActionName | null | undefined): boolean {
  return !!item && item.kind === 'approval' && item.preview?.kind === 'plugin_call';
}

// These approvals bind an exact request or version. Use the platform tool name,
// not preview.tool_name, which may be a similarly named third-party operation.
export function fixedApprovalKind(item: ActionName) {
  if (item.kind !== 'approval') return;
  switch (item.tool_name) {
    case 'component_create':
    case 'component_delete':
    case 'mcp_search':
    case 'mcp_deploy':
    case 'mcp_disable':
      return item.tool_name;
    default:
      if (item.tool_name?.startsWith('managed__')) return 'managed_call';
  }
}

const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';

export interface FixedApproval {
  fields: [string, string][];
  title: string;
  reason: string;
  impact: string;
  approve: string;
  destructive: boolean;
}

export function fixedApprovalReview(item: PendingActionView, zh: boolean): FixedApproval | undefined {
  const kind = fixedApprovalKind(item);
  if (!kind) return;
  if (kind === 'component_create' || kind === 'component_delete') return componentReview(item, zh);
  const args = item.arguments ?? {};
  const reason = str(item.reason);
  const name = str(item.preview?.title);
  const description = str(item.preview?.description);
  const fields: [string, string][] = [
    [zh ? '操作对象' : 'Target', name || str(args.name) || item.tool_name],
    [zh ? '请求详情' : 'Details', description],
  ];
  const details = { fields, reason, destructive: kind === 'mcp_disable' };
  if (kind === 'mcp_search') {
    const mcpURL = str(args.mcp_url);
    if (mcpURL) {
      if (!description.includes(mcpURL)) fields.push(['MCP URL', mcpURL]);
      return {
        ...details,
        title: zh ? '查看远程 MCP 工具列表' : 'List remote MCP tools',
        impact: zh ? '匿名连接指定服务，完成初始化并请求工具列表（tools/list）。不会调用工具或部署服务。'
          : 'Initialize an anonymous connection and request the tool list (tools/list). No tools will run and no service will be deployed.',
        approve: zh ? '仅查看工具列表' : 'List tools once',
      };
    }
    const url = str(args.openapi_url);
    const query = str(args.query);
    if (url && !description.includes(url)) fields.push(['OpenAPI URL', url]);
    if (query && query !== description) fields.push([zh ? '检索词' : 'Query', query]);
    return {
      ...details,
      title: url ? (zh ? '读取 OpenAPI 文档' : 'Fetch OpenAPI document') : (zh ? '检索 MCP 服务' : 'Search for MCP services'),
      impact: url
        ? (zh ? '仅本次向指定地址请求 OpenAPI 文档，不会部署服务。'
          : 'Fetch the OpenAPI document from this address once. No service will be deployed.')
        : (zh ? '仅本次将检索词发送给外部搜索服务，不会部署服务。'
          : 'Send this query to an external search service once. No service will be deployed.'),
      approve: url ? (zh ? '仅允许本次读取' : 'Allow one fetch') : (zh ? '仅允许本次检索' : 'Allow one search'),
    };
  }
  if (kind === 'managed_call') {
    // The managed tool name identifies a version, not its transport or side effects.
    if (name.startsWith('调用远程 MCP')) return {
      ...details,
      title: zh ? '调用远程 MCP 工具' : 'Run remote MCP tool',
      impact: zh ? '通过 tools/call 将所列参数匿名发送给远程服务。调用可能修改数据或触发其他操作。后续调用仍需逐次确认。'
        : 'Send the listed arguments anonymously to the remote service via tools/call. This may change data or trigger other actions. Each future call requires approval.',
      approve: zh ? '仅允许本次调用' : 'Allow one call',
    };
    const get = name.startsWith('公开 HTTPS GET');
    return {
      ...details,
      title: zh ? '调用 MCP 服务' : 'Call MCP service',
      impact: get
        ? (zh ? '通过 HTTPS 发送一次 HTTP GET 请求，接收方会看到路径和查询参数。远程服务仍可能触发其他操作。后续调用需逐次确认。'
          : 'Send one HTTP GET request over HTTPS. The recipient sees the path and query parameters and may take other actions. Each future call requires approval.')
        : (zh ? '本次请求可能修改外部数据或触发其他操作。后续调用仍需逐次确认。'
          : 'This request may change external data or trigger other actions. Each future call requires approval.'),
      approve: zh ? '仅允许本次请求' : 'Allow one request',
    };
  }
  const target = str(args.name);
  if (target && target !== name && name) fields.push([zh ? '名称' : 'Name', target]);
  const version = str(args.version);
  if (version && !description.includes(version)) fields.push([zh ? '版本' : 'Version', version]);
  if (kind === 'mcp_disable') return {
    ...details,
    title: zh ? '停用 MCP 服务' : 'Disable MCP service',
    impact: zh ? '停用后，这位同事无法再通过此版本发起请求。'
      : 'This teammate will no longer be able to make requests using this version.',
    approve: zh ? '确认停用' : 'Disable version',
  };
  const keep = args.keep === true;
  fields.push([zh ? '部署期限' : 'Duration', keep
    ? (zh ? '长期保留，供后续委托复用。' : 'Keep this version available for future requests.')
    : (zh ? '仅限本次委托。收到下一条用户消息或满 1 小时即失效，以先到者为准。'
      : 'For this task only. Expires after 1 hour or when you send your next message, whichever comes first.')]);
  return {
    ...details,
    title: keep ? (zh ? '长期部署 MCP 版本' : 'Deploy persistent MCP version')
      : (zh ? '临时部署 MCP 版本' : 'Deploy temporary MCP version'),
    impact: zh ? '启用这个已通过测试的版本。部署旧版本会回滚当前版本。外发请求仍需逐次确认。'
      : 'Activate this tested version. Deploying an older version rolls back the current one. Each outbound request still requires approval.',
    approve: keep ? (zh ? '确认长期部署' : 'Deploy and keep') : (zh ? '确认临时部署' : 'Deploy temporarily'),
  };
}

function componentReview(item: PendingActionView, zh: boolean): FixedApproval {
  const args = item.arguments ?? {};
  const definition = isRecord(args.definition) ? args.definition : {};
  const details: Pick<FixedApproval, 'fields' | 'reason' | 'destructive'> = {
    fields: [
      [zh ? '组件' : 'Component', str(item.preview?.title) || str(definition.name) || str(args.name)],
      [zh ? '用途' : 'Purpose', str(item.preview?.description) || str(definition.description)],
    ],
    reason: str(item.reason),
    destructive: item.tool_name === 'component_delete',
  };
  if (details.destructive) return {
    ...details,
    title: zh ? '删除组件' : 'Delete component',
    impact: zh ? '删除后这位同事将无法再调用该组件。已有会话记录会保留。'
      : 'This teammate will lose access to the component. Existing chat history will remain.',
    approve: zh ? '确认删除' : 'Delete component',
  };
  if (isRecord(args.source)) {
    const { repo, max_pages } = args.source;
    const target = str(repo) && typeof max_pages === 'number'
      ? (zh ? ` GitHub 仓库 ${str(repo)} 的未关闭 Issue，最多 ${max_pages} 页`
        : `up to ${max_pages} pages of open issues from GitHub repository ${str(repo)}`)
      : (zh ? '指定数据' : 'the requested data');
    return {
      ...details,
      title: zh ? '读取数据并统计' : 'Read and analyze data',
      impact: zh ? `仅本次读取${target}。计算后不保存组件，也不授予后续访问权。`
        : `Read ${target} once for analysis. The component is temporary and access applies only to this request.`,
      approve: zh ? '仅允许本次读取' : 'Allow one read',
    };
  }
  if (args.keep === true) return {
    ...details,
    title: zh ? '保存组件' : 'Save component',
    impact: zh ? '保存组件定义和测试样本，供这位同事以后复用。此次确认不授予数据访问权。'
      : 'Save the definition and test sample for this teammate to reuse. This grants no data access.',
    approve: zh ? '确认保存' : 'Save component',
  };
  return {
    ...details,
    title: zh ? '临时创建组件' : 'Create temporary component',
    impact: zh ? '组件仅在本轮使用，不会保存。' : 'Use this component for the current turn only, without saving it.',
    approve: zh ? '仅批准这次' : 'Approve once',
  };
}

/** MCP servers may wrap request fields under data/params, e.g. im_v1_message_create. */
function fields(item: PendingActionView): Field[] {
  const result: Field[] = [];
  for (const [key, value] of Object.entries(item.arguments ?? {})) {
    if (['data', 'params', 'payload', 'body'].includes(key) && isRecord(value)) {
      for (const [child, v] of Object.entries(value)) result.push({ group: key, key: child, value: v });
    } else {
      result.push({ key, value });
    }
  }
  return result;
}

export function reviewTarget(item: PendingActionView, zh = true): string {
  if (item.tool_name === 'notify_feishu') return zh ? '已绑定的飞书私聊' : 'Linked Feishu DM';
  const target = fields(item).filter(({ key }) => destinations.includes(key))
    .flatMap(({ value }) => Array.isArray(value) ? value : [value])
    .filter((v) => (typeof v === 'string' && v.trim()) || typeof v === 'number');
  return [...new Set(target)].join(' · ');
}

export function reviewAttachments(item: PendingActionView): ReviewAttachment[] {
  const result: ReviewAttachment[] = [];
  for (const { key, value } of fields(item)) {
    if (!files.has(key)) continue;
    const byId = key === 'deliverable_id' || key === 'deliverable_ids';
    for (const file of Array.isArray(value) ? value : [value]) {
      if (typeof file === 'string' && file.trim()) {
        result.push(byId ? { id: file, name: file } : { name: file });
      } else if (isRecord(file)) {
        const id = typeof file.deliverable_id === 'string' ? file.deliverable_id : undefined;
        const name = file.name || file.file_name || file.path || id;
        if (typeof name === 'string') result.push(id ? { id, name } : { name });
      }
    }
  }
  return result;
}

// Only omit the duplicate row for references already represented by a preview.
// Extra fields such as paths, links or permissions must remain in the review.
export function isPreviewedReference({ key, value }: Field): boolean {
  if (!files.has(key)) return false;
  const refs = Array.isArray(value) ? value : [value];
  return refs.length > 0 && refs.every(ref => {
    if (typeof ref === 'string') return !!ref.trim() && (key === 'deliverable_id' || key === 'deliverable_ids');
    return isRecord(ref) && typeof ref.deliverable_id === 'string' && !!ref.deliverable_id.trim() &&
      Object.entries(ref).every(([k, v]) => ['deliverable_id', 'name', 'file_name'].includes(k) && typeof v === 'string');
  });
}

function editableField(item: PendingActionView, entries: Field[]): EditableField | undefined {
  const sched = scheduleActionKind(item);
  const skill = skillActionKind(item);
  const keys = isOutgoing(item) ? ['text', 'message', 'content', 'body']
    : isComment(item) ? ['body']
    : (sched === 'create' || sched === 'update') ? ['prompt']
    : skill === 'save' ? ['body']
    : ['bash', 'bash.exec', 'local__bash'].includes(operation(item)) ? ['command'] : [];
  const candidates = entries.filter((e) => keys.includes(e.key) && typeof e.value === 'string');
  // Never pick a field to patch if more than one candidate could be the message.
  if (candidates.length !== 1) return;
  const field = candidates[0];
  const text = field.value as string;
  if (field.key === 'content' && text.trim().startsWith('{')) {
    try {
      const content: unknown = JSON.parse(text);
      if (!isRecord(content) || Object.keys(content).length !== 1 || typeof content.text !== 'string') return;
      return { ...field, text: content.text, encoded: true };
    } catch {
      // Plain text may start with a brace.
    }
  }
  return { ...field, text };
}

export function reviewFields(item: PendingActionView) {
  const entries = fields(item);
  const body = editableField(item, entries);
  // Keep every other argument visible, notably account, recipients and PR review verdict.
  const metadata = entries.filter(e => e.key !== body?.key || e.group !== body?.group);
  return { body, metadata };
}

export function patchReview(item: PendingActionView, text: string, zh: boolean): Args {
  if (fixedApprovalKind(item)) throw new Error(zh ? '本次审批不支持修改参数。' : 'These approval arguments cannot be edited.');
  const { body } = reviewFields(item);
  if (body) {
    if (!text.trim()) throw new Error(zh ? '请填写修改后的内容。' : 'Enter the revised content.');
    const args = item.arguments ?? {};
    const value = body.encoded ? JSON.stringify({ text }) : text;
    if (body.group) return { ...args, [body.group]: { ...args[body.group] as Args, [body.key]: value } };
    return { ...args, [body.key]: value };
  }
  let updated: unknown;
  try {
    updated = JSON.parse(text);
  } catch {
    throw new Error(zh ? '请填写有效的 JSON 对象。' : 'Enter a valid JSON object.');
  }
  if (!isRecord(updated) || !Object.keys(updated).length) {
    throw new Error(zh ? '参数需要是非空的 JSON 对象。' : 'Arguments must be a nonempty JSON object.');
  }
  return updated;
}
