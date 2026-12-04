import { networkFromChainId, VOCDONI_NETWORKS, type VocdoniNetwork } from '@vocdoni/api-client'

// TRY runs its own chain (vocdoni/TRY/*): the SDK has no network for it, and there is no explorer.
// shortcut: TRY_GATEWAY_URL and getChainGatewayUrl's TRY check stand in for an SDK network; they go once the
// SDK knows TRY.
export const TRY_GATEWAY_URL = 'https://api-try.vocdoni.net/v2'

// The app environment (`VOCDONI_ENVIRONMENT`) → SDK network: none for `try`, and anything unknown falls back to dev.
export const getVocdoniNetwork = (environment: string = 'dev'): VocdoniNetwork | undefined => {
  const env = environment.toLowerCase()
  if (env === 'try') return undefined
  return env === 'prod' || env === 'stg' ? env : 'dev'
}

/** Vochain gateway base URL of a chain id: the SDK's, TRY's own, or undefined for a chain neither knows. */
export const getChainGatewayUrl = (chainId: string | null | undefined): string | undefined => {
  const network = networkFromChainId(chainId)
  if (network) return VOCDONI_NETWORKS[network].gateway
  return chainId?.split('/')[1]?.toUpperCase() === 'TRY' ? TRY_GATEWAY_URL : undefined
}
