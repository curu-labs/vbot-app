/**
 * Model layer vocabulary for hosts and UI.
 *
 * Thin re-export of `@vbot/core-contracts/models` — the single source of truth
 * for concrete defaults, capabilities and pricing. WebView code should import from here
 * (via `@vbot/shared`) rather than declaring its own model lists; host
 * processes may import the agent-core subpath directly.
 *
 */

export {
    DEFAULT_MODEL,
    firstPartyNameToCanonical,
    type ModelShortName,
    type CapabilityProvider,
    capabilityProviderFor,
    modelSupportsThinking,
    modelSupportsAdaptiveThinking,
    type ModelCosts,
    type ModelUsageTokens,
    getModelCosts,
    calculateUSDCost,
    formatModelPricing,
    getModelPricingString,
} from '@vbot/core-contracts/models';
