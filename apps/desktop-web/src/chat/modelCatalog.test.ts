import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModelCatalog, PERSONAL_GATEWAY, PLATFORM_GATEWAY } from './modelCatalog.ts';

const catalog = {
  platformModels: [
    { id: 'small', name: 'Small', tier: 'light', context_window: 936000 },
    { id: 'medium', tier: 'standard', context_window: 328000 },
    { id: 'large', tier: 'heavy', context_window: 1000000 },
    { id: 'untiered' },
  ],
  platformDefault: 'small',
  personalModels: ['large', '  own ', 'own', ''],
  personalEnabled: false,
  activeModel: 'small',
};

test('catalogue shows the platform tiers and context sizes without inventing missing metadata', () => {
  const state = buildModelCatalog(catalog);
  assert.equal(state.activeProvider, PLATFORM_GATEWAY);
  const [cloud, personal] = state.providers;
  assert.deepEqual(cloud.models, ['small', 'medium', 'large', 'untiered']);
  assert.deepEqual(cloud.models.map((id) => cloud.modelCapabilities?.[id].intelligenceTier), ['fast', 'high', 'ultra', undefined]);
  assert.deepEqual(cloud.models.map((id) => cloud.modelCapabilities?.[id].contextBadge), ['936K', '328K', '1M', undefined]);
  assert.equal(cloud.modelCapabilities?.small.displayName, 'Small');
  assert.deepEqual(personal.models, ['large', 'own']);
  assert.equal(personal.defaultModel, undefined);
});

test('same model ID on a personal gateway retains its own user-supplied window and no platform tier', () => {
  const state = buildModelCatalog({ ...catalog, personalEnabled: true, activeModel: 'large', personalContext: 16000 });
  assert.equal(state.activeProvider, PERSONAL_GATEWAY);
  const [cloud, personal] = state.providers;
  assert.equal(cloud.defaultModel, 'small');
  assert.equal(personal.defaultModel, 'large');
  assert.equal(personal.modelCapabilities?.large.contextBadge, '16K');
  assert.equal(personal.modelCapabilities?.large.intelligenceTier, undefined);
  assert.equal(personal.modelCapabilities?.own, undefined);
});

test('a personal gateway without a model-list endpoint shows its manual default only', () => {
  const state = buildModelCatalog({ ...catalog, personalEnabled: true, personalModels: [], activeModel: 'manual' });
  const [cloud, personal] = state.providers;
  assert.deepEqual(personal.models, ['manual']);
  assert.equal(cloud.models.includes('manual'), false);
});

test('a legacy platform preference does not replace the gateway default badge', () => {
  const state = buildModelCatalog({ ...catalog, activeModel: 'large' });
  assert.equal(state.activeModel, 'large');
  assert.equal(state.providers[0].defaultModel, 'small');
});
