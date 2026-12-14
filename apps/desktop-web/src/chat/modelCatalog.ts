import type { CatalogModelCapabilities, ProviderCatalogData } from '@vbot/shared';

export const PLATFORM_GATEWAY = 'vbot-cloud';
export const PERSONAL_GATEWAY = 'vbot-byok';

/** One model of the platform gateway's catalogue (`llm.models`). */
export interface PlatformModel {
  id: string;
  name?: string;
  tier?: string;
  context_window?: number;
  max_output_tokens?: number;
}

function contextInfo(tokens?: number) {
  if (!tokens || tokens <= 0) return {};
  return {
    contextWindow: tokens,
    contextBadge: tokens >= 1_000_000
      ? `${Math.round(tokens / 100_000) / 10}M`
      : tokens >= 1_000 ? `${Math.round(tokens / 1000)}K` : String(tokens),
  };
}

function modelIds(models: readonly string[], defaultModel?: string) {
  return [...new Set([...models, defaultModel ?? ''].map((id) => id.trim()).filter(Boolean))];
}

/** A personal gateway can use the same ID with different capabilities, or have no listing API. */
export function buildModelCatalog({
  platformModels, platformDefault, personalModels, personalEnabled, personalContext, activeModel,
}: {
  platformModels: readonly PlatformModel[];
  platformDefault: string;
  personalModels: readonly string[];
  personalEnabled: boolean;
  personalContext?: number;
  activeModel: string;
}): ProviderCatalogData {
  const activeProvider = personalEnabled ? PERSONAL_GATEWAY : PLATFORM_GATEWAY;
  const cloudModel = personalEnabled ? platformDefault : activeModel;
  const personalDefault = personalEnabled ? activeModel : undefined;
  const capabilities: Record<string, CatalogModelCapabilities> = {};
  for (const model of platformModels) {
    const tier = model.tier === 'heavy' ? 'ultra'
      : model.tier === 'standard' ? 'high' : model.tier === 'light' ? 'fast' : undefined;
    capabilities[model.id.trim()] = {
      supportsVision: true,
      ...(model.name ? { displayName: model.name } : {}),
      ...contextInfo(model.context_window),
      ...(tier ? { intelligenceTier: tier } : {}),
    };
  }
  return {
    activeProvider,
    activeModel,
    planProvider: activeProvider,
    planModel: activeModel,
    providers: [
      {
        id: PLATFORM_GATEWAY,
        name: 'VBot Cloud Gateway',
        models: modelIds(platformModels.map((m) => m.id), cloudModel),
        defaultModel: platformDefault,
        smallFastModel: platformModels.find((m) => m.tier === 'light')?.id ?? platformDefault,
        planModel: cloudModel,
        supportsVision: true,
        modelCapabilities: capabilities,
        credentialEnvName: 'VBOT_API_KEY',
        credentialSource: 'env',
      },
      {
        id: PERSONAL_GATEWAY,
        name: 'Custom LLM Gateway (BYOK)',
        models: modelIds(personalModels, personalDefault),
        defaultModel: personalDefault,
        planModel: personalDefault,
        supportsVision: true,
        ...(personalDefault && personalContext ? {
          modelCapabilities: {
            [personalDefault]: { supportsVision: true, ...contextInfo(personalContext) },
          },
        } : {}),
        credentialSource: personalEnabled ? 'secret' : null,
      },
    ],
  };
}
