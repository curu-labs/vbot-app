/** 模型品牌图标：优先按模型名识别，其次按提供商；都未知时回退 Sparkles。 */
import type { ComponentType } from 'react';
import { Sparkles } from 'lucide-react';
import { type IconSvgProps, ClaudeIcon, DeepseekIcon, GeminiIcon, GrokIcon, KimiIcon, OpenAIIcon, QwenIcon, ZhipuIcon } from './icons';

const BRAND_ICON: Record<string, ComponentType<IconSvgProps>> = {
  claude: ClaudeIcon,
  openai: OpenAIIcon,
  kimi: KimiIcon,
  zhipu: ZhipuIcon,
  deepseek: DeepseekIcon,
  qwen: QwenIcon,
  gemini: GeminiIcon,
  grok: GrokIcon,
};
const PROVIDER_BRAND: Record<string, string> = {
  moonshot: 'kimi',
  'kimi-code': 'kimi',
  zhipu: 'zhipu',
  deepseek: 'deepseek',
  dashscope: 'qwen',
};
const MODEL_BRAND_RULES: ReadonlyArray<[RegExp, string]> = [
  [/claude/, 'claude'],
  [/\b(gpt|o[134])[-\s]/, 'openai'],
  [/kimi|moonshot/, 'kimi'],
  [/glm|zhipu/, 'zhipu'],
  [/deepseek/, 'deepseek'],
  [/qwen|bailian/, 'qwen'],
  [/gemini/, 'gemini'],
  [/grok/, 'grok'],
];

export const modelBrand = (providerId: string, model: string): string | undefined => {
  const normalized = model.toLowerCase();
  return MODEL_BRAND_RULES.find(([re]) => re.test(normalized))?.[1] ?? PROVIDER_BRAND[providerId];
};

export function BrandIcon({ brand, size }: { brand: string | undefined; size: number }) {
  const Brand = brand ? BRAND_ICON[brand] : undefined;
  return Brand ? <Brand size={size} /> : <Sparkles size={size} />;
}
