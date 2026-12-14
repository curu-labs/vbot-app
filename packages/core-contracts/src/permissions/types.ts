export const EXTERNAL_PERMISSION_MODES = [
  'acceptEdits',
  'bypassPermissions',
  'default',
  'dontAsk',
  'plan',
] as const

export type ExternalPermissionMode = (typeof EXTERNAL_PERMISSION_MODES)[number]
export type PermissionMode = ExternalPermissionMode | 'auto' | 'bubble'

export const PERMISSION_MODES = [
  ...EXTERNAL_PERMISSION_MODES,
  'auto',
  'bubble',
] as const satisfies readonly PermissionMode[]

export function isExternalPermissionMode(value: unknown): value is ExternalPermissionMode {
  return typeof value === 'string' && (EXTERNAL_PERMISSION_MODES as readonly string[]).includes(value)
}

export type PermissionBehavior = 'allow' | 'deny' | 'ask'

export type BashTrustDuration = 'session' | 'persist'

export type BashTrustScope =
  | 'full-command'
  | 'base-command'
  | 'entire-tool'
  | 'custom'

export type BashTrustInput = {
  exactRuleContent: string
  families: string[]
  prefixRule?: string
}
