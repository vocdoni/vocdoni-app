import { useElection } from '@vocdoni/react-components'

// The process read carries the census member count directly (`census.size`, response-only;
// for a published process it equals the on-chain maxCensusSize). The backend serializes it
// with omitempty, so an absent field means an empty census.
export const useCensusSize = () => {
  const { election } = useElection()
  return { size: election?.census?.size ?? 0 }
}
