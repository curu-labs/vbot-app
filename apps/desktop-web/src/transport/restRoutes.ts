/**
 * Maps the client's logical method names (`bot.list`, `turn.submit`, ...) onto the
 * C2 v3 REST routes of `vbot-controld` (`control/http/rest_v1.go`).
 *
 * Path parameters (`{name}`) are taken out of `params`; what is left travels in the
 * query string (GET/DELETE) or the JSON body (POST/PUT/PATCH).
 */
import { RpcError } from './socket.ts';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Params = Record<string, unknown>;

export interface RestRequestSpec {
  httpMethod: HttpMethod;
  /** Path below the server origin, path parameters already URL-encoded. */
  path: string;
  query?: Record<string, string>;
  /** Present for POST/PUT/PATCH. */
  body?: Params;
}

/** Verb, path template, forced query and params to discard; a resolver serves methods whose route depends on the params. */
type Tuple = readonly [HttpMethod, string, Record<string, string>?, (readonly string[])?];
type Route = Tuple | ((p: Params) => Tuple);

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// Memories live under the bot, or under /team-memories for the team scope.
const memory = (verb: HttpMethod, tail: string, extra?: Record<string, string>): Route => (p) => (
  p.scope === 'team'
    ? [verb, `/team-memories${tail}`, extra, ['scope', 'bot_id']]
    : [verb, `/bots/{bot_id}/memories${tail}`, extra, ['scope']]
);

const ROUTES: Record<string, Route> = {
  // Auth, user, LLM
  'auth.whoami': ['GET', '/auth/me'],
  'auth.password.change': ['POST', '/auth/password'],
  'user.facts.list': ['GET', '/user/facts'],
  'user.facts.set': ['PUT', '/user/facts'],
  'user.usage.summary': ['GET', '/user/usage'],
  'user.llm.get': ['GET', '/user/llm'],
  'user.llm.save': ['PUT', '/user/llm'],
  'user.llm.probe_models': ['POST', '/user/llm/probe'],
  'llm.models': ['GET', '/llm/models'],
  'pending.list': ['GET', '/pending'],

  // Sessions, turns, queue, tasks, gates
  'session.list': ['GET', '/sessions'],
  'session.history': ['GET', '/sessions/{session_id}/history'],
  'session.notes': ['GET', '/sessions/{session_id}/notes'],
  'session.stream': ['GET', '/sessions/{session_id}/stream'],
  'session.export_markdown': ['GET', '/sessions/{session_id}/export', { format: 'json' }],
  'turn.submit': ['POST', '/sessions/{session_id}/turns'],
  'turn.cancel': ['POST', '/sessions/{session_id}/turns/cancel'],
  'queue.update': ['PATCH', '/sessions/{session_id}/queue/{inbox_id}'],
  'queue.remove': ['DELETE', '/sessions/{session_id}/queue/{inbox_id}'],
  'queue.clear': ['DELETE', '/sessions/{session_id}/queue'],
  'tasks.list': ['GET', '/sessions/{session_id}/tasks'],
  'tasks.cancel': ['POST', '/sessions/{session_id}/tasks/{handle}/cancel'],
  'approval.respond': ['POST', '/actions/{action_id}/approve'],
  'question.respond': ['POST', '/actions/{action_id}/answer'],

  // Bots
  'bot.templates': ['GET', '/bots/templates'],
  'bot.spec.import': ['POST', '/bots/import-spec'],
  'bot.list': ['GET', '/bots'],
  'bot.create': ['POST', '/bots'],
  'bot.update': ['PATCH', '/bots/{bot_id}'],
  'bot.delete': ['DELETE', '/bots/{bot_id}'],
  'bot.onboarding.start': ['POST', '/bots/{bot_id}/onboarding'],
  'bot.chats.list': ['GET', '/bots/{bot_id}/chats'],
  'bot.grants.list': ['GET', '/bots/{bot_id}/grants'],
  'bot.grants.save': ['PUT', '/bots/{bot_id}/grants'],
  'bot.usage.get': ['GET', '/bots/{bot_id}/usage'],
  'bot.usage.set_limit': ['PUT', '/bots/{bot_id}/usage/limit'],
  'bot.schedules.list': ['GET', '/bots/{bot_id}/schedules'],
  'bot.schedules.save': ['PUT', '/bots/{bot_id}/schedules'],
  'bot.schedules.delete': ['DELETE', '/bots/{bot_id}/schedules/{schedule_id}'],
  'bot.schedules.run_now': ['POST', '/bots/{bot_id}/schedules/{schedule_id}/run'],
  'bot.deliverables.list': ['GET', '/bots/{bot_id}/deliverables'],
  'bot.deliverables.content': ['GET', '/deliverables/{deliverable_id}/content', { format: 'json' }],
  'bot.deliverables.delete': ['DELETE', '/deliverables/{deliverable_id}'],
  // The route needs a bot segment; the server resolves the draft by `draft_id`.
  'bot.export_draft.get': (p) => ['GET', `/bots/${str(p.bot_id) ? '{bot_id}' : '_'}/export-draft`],
  'bot.share.publish': ['POST', '/bots/{bot_id}/share'],
  'bot.share.revoke': ['DELETE', '/bots/{bot_id}/share'],
  'bot.share.preview': ['GET', '/shares/{code}'],
  'bot.share.import': ['POST', '/shares/{code}/import'],
  'market.templates.import': ['POST', '/market/templates/{template_id}/import'],

  // Memory governance
  'bot.memories.list': memory('GET', '', undefined),
  'bot.memories.save': memory('POST', ''),
  'bot.memories.replace': memory('PATCH', '/{memory_id}'),
  'bot.memories.delete': memory('DELETE', '/{memory_id}'),
  'bot.memories.journal': memory('GET', '/journal'),
  'bot.memories.undo': ['POST', '/memory-journal/{journal_id}/undo'],
  'bot.memories.tidy': ['POST', '/bots/{bot_id}/memories/tidy'],

  // Machine, runners, workspaces, takeover, devices
  'machine.status': ['GET', '/machine'],
  'machine.wake': ['POST', '/machine/wake'],
  'workspace.files': ['GET', '/workspaces/files'],
  'workspace.read_file': ['GET', '/workspaces/file'],
  'workspace.upload_file': ['POST', '/bots/{bot_id}/upload'],
  'takeover.status': ['GET', '/bots/{bot_id}/takeover'],
  'takeover.acquire': ['POST', '/bots/{bot_id}/takeover/acquire'],
  'takeover.touch': ['POST', '/bots/{bot_id}/takeover/touch'],
  'takeover.release': ['POST', '/bots/{bot_id}/takeover/release'],
  'device.list': ['GET', '/devices'],
  'device.set_grant': ['PUT', '/devices/{runner_id}/grant'],
  'device.delete': ['DELETE', '/devices/{runner_id}'],
  'device.rules.delete': ['DELETE', '/devices/{runner_id}/rules'],

  // Ecosystem, apps, skills, channels, integrations
  'ecosystem.connections.list': ['GET', '/ecosystem/connections'],
  'ecosystem.connections.save': ['PUT', '/ecosystem/connections'],
  'ecosystem.connections.test': (p) => ['POST', str(p.connection_id) ? '/ecosystem/connections/{connection_id}/test' : '/ecosystem/connections/test'],
  'ecosystem.connections.delete': ['DELETE', '/ecosystem/connections/{connection_id}'],
  'ecosystem.connections.tools': ['GET', '/ecosystem/connections/{connection_id}/tools'],
  'apps.catalog.list': ['GET', '/apps/catalog'],
  'apps.catalog.connect': ['POST', '/apps/catalog/{slug}/connect'],
  'apps.oauth.start': ['POST', '/apps/oauth/start'],
  'apps.device.start': ['POST', '/apps/device/start'],
  'apps.device.status': (p) => ['GET', `/apps/device/${enc(str(p.flow_id) || str(p.slug))}`, undefined, ['flow_id', 'slug']],
  'apps.device.cancel': (p) => ['POST', `/apps/device/${enc(str(p.flow_id) || str(p.slug))}/cancel`, undefined, ['flow_id', 'slug']],
  'skills.list': ['GET', '/skills'],
  'skills.save': ['PUT', '/skills'],
  'skills.undo': ['POST', '/skills/{skill_id}/undo'],
  'skills.delete': ['DELETE', '/skills/{skill_id}'],
  'channel.feishu.status': ['GET', '/channels/feishu'],
  'channel.feishu.configure': ['PUT', '/channels/feishu'],
  'channel.feishu.bind_code': ['POST', '/channels/feishu/bind-code'],
  'channel.feishu.set_away': ['PUT', '/channels/feishu/away'],
  'channel.feishu.push_policy': ['PUT', '/channels/feishu/push-policy'],
  'channel.feishu.scan.start': ['POST', '/channels/feishu/scan'],
  'channel.feishu.scan.status': (p) => ['GET', `/channels/feishu/scan/${enc(str(p.flow_id) || 'current')}`, undefined, ['flow_id']],
  'cursor.status': ['GET', '/integrations/cursor'],
  'cursor.signin': ['POST', '/integrations/cursor/signin'],
  'cursor.signout': ['POST', '/integrations/cursor/signout'],
  'grok.preview': ['POST', '/imports/grok/preview'],
  'grok.import': ['POST', '/imports/grok/import'],
  'coder.workspaces.list': ['GET', '/coder/workspaces'],
  'coder.workspaces.wake': ['POST', '/coder/workspaces/{workspace_name}/wake'],
  'vcoder.tasks.list': ['GET', '/vcoder/tasks'],
  'vcoder.tasks.get': ['GET', '/vcoder/tasks/{task_id}'],
  'vcoder.tasks.approve': ['POST', '/vcoder/tasks/{task_id}/approve'],

  // Platform admin
  'admin.overview': ['GET', '/admin/overview'],
  'admin.hub.status': ['GET', '/admin/hub'],
  'admin.hub.sync': ['POST', '/admin/hub/sync'],
  'admin.users.create': ['POST', '/admin/users'],
  'admin.users.update': ['PATCH', '/admin/users/{user_id}'],
  'admin.users.delete': ['DELETE', '/admin/users/{user_id}'],
  'admin.machines.control': ['POST', '/admin/machines/{machine_id}/control'],
  'admin.skills.save': ['PUT', '/admin/skills'],
  'admin.skills.toggle': ['POST', '/admin/skills/{skill_id}/toggle'],
  'admin.skills.delete': ['DELETE', '/admin/skills/{skill_id}'],
  'admin.mcp.catalog.save': ['PUT', '/admin/mcp-catalog'],
  'admin.mcp.catalog.toggle': ['POST', '/admin/mcp-catalog/{app_id}/toggle'],
  'admin.mcp.catalog.delete': ['DELETE', '/admin/mcp-catalog/{app_id}'],
  'admin.market.save': ['PUT', '/admin/market'],
  'admin.market.toggle': ['POST', '/admin/market/{template_id}/toggle'],
  'admin.market.import_batch': ['POST', '/admin/market/import-batch'],
  'admin.market.delete': ['DELETE', '/admin/market/{template_id}'],
};

function enc(v: string): string {
  return encodeURIComponent(v);
}

const bodiless = (m: HttpMethod) => m === 'GET' || m === 'DELETE';

export function resolveRestRequest(method: string, params: Params = {}): RestRequestSpec {
  const raw = Object.hasOwn(ROUTES, method) ? ROUTES[method] : undefined;
  if (!raw) throw new RpcError(method, 'not_found', `unknown method ${method}`, 404);
  const [httpMethod, template, forced, drop = []] = typeof raw === 'function' ? raw(params) : raw;

  const rest: Params = { ...params };
  for (const k of drop) delete rest[k];
  const path = `/api/v1${template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = params[key];
    if (typeof v !== 'string' && typeof v !== 'number') throw new RpcError(method, 'invalid_argument', `missing ${key}`, 400);
    delete rest[key];
    return enc(String(v));
  })}`;

  if (!bodiless(httpMethod)) return { httpMethod, path, body: rest, ...(forced ? { query: forced } : {}) };
  const query: Record<string, string> = { ...forced };
  for (const [k, v] of Object.entries(rest)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    query[k] = v === true ? '1' : Array.isArray(v) ? v.join(',') : String(v);
  }
  return { httpMethod, path, ...(Object.keys(query).length ? { query } : {}) };
}
