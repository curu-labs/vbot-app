/**
 * 技能的业务接口：技能列表、保存、按名称或 ID 读取、删除与撤销。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

/** 技能列表；传 bot_id 时按该员工筛选，include_body 决定是否带正文。 */
export const listSkills = (api: ApiClient, query?: Query<'listSkills'>) =>
  api.unwrap(api.GET('/api/v1/skills', { params: { query } }));

/** 新建或更新技能（upsert）。 */
export const saveSkill = (api: ApiClient, body: Schemas['SaveSkillInput']) =>
  api.unwrap(api.PUT('/api/v1/skills', { body }));

export const getSkillByName = (api: ApiClient, name: string) =>
  api.unwrap(api.GET('/api/v1/skills/by-name/{name}', { params: { path: { name } } }));

export const getSkill = (api: ApiClient, skillId: string) =>
  api.unwrap(api.GET('/api/v1/skills/{id}', { params: { path: { id: skillId } } }));

export const deleteSkill = (api: ApiClient, skillId: string) =>
  api.unwrap(api.DELETE('/api/v1/skills/{id}', { params: { path: { id: skillId } } }));

/** 回退到上一版本；expectSha256 为当前版本摘要，用于乐观并发校验。 */
export const undoSkill = (api: ApiClient, skillId: string, expectSha256?: string) =>
  api.unwrap(
    api.POST('/api/v1/skills/{id}/undo', {
      params: { path: { id: skillId } },
      body: expectSha256 ? { expect_sha256: expectSha256 } : {},
    }),
  );
