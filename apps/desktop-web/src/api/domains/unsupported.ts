/**
 * 契约中尚不存在的接口的统一占位。
 *
 * 旧协议中存在、但 C2 v3 契约没有对应接口的功能，统一返回 Unsupported 错误，
 * 界面据 `ApiError.isUnsupported` 显示“暂不支持”，而不是报网络错误或静默失败。
 * 服务端补上接口后，只需把对应占位替换为真实调用。
 */
import I18n from '@vbot/ui/i18n/index.ts';
import { ApiError, ApiErrorCode } from '../errors.ts';

/** 返回一个立即失败的 Promise；feature 为便于排查的功能标识，例如 `admin.settings.get`。 */
export function notInContract<T = never>(feature: string): Promise<T> {
  return Promise.reject(
    new ApiError({
      status: 0,
      code: ApiErrorCode.Unsupported,
      message: I18n.isZh() ? `暂不支持该功能（${feature}）` : `This feature is not supported yet (${feature}).`,
      method: 'N/A',
      path: feature,
    }),
  );
}
