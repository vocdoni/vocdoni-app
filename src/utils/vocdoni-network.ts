import type { VocdoniNetwork } from '@vocdoni/api-client'

// TRY runs its own chain (vocdoni/TRY/*): the SDK has no network for it, and there is no explorer.
export const TRY_GATEWAY_URL = 'https://api-try.vocdoni.net/v2'

// The app environment (`VOCDONI_ENVIRONMENT`) → SDK network: none for `try`, and anything unknown falls back to dev.
export const getVocdoniNetwork = (environment: string = 'dev'): VocdoniNetwork | undefined => {
  const env = environment.toLowerCase()
  if (env === 'try') return undefined
  return env === 'prod' || env === 'stg' ? env : 'dev'
}
