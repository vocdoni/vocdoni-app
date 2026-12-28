import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { CensusCheckout, readStoredPending } from '~components/Pricing/CensusCheckout'
import { markMemberDraftBought, memberDraftCensusId } from '~components/Memberbase/Members/memberDraft'
import { membersCensusPath } from '~components/Memberbase/membersHandoff'

// A whole number from a search param, or undefined when it is missing or not one
const wholeNumber = (value: string | null) => (value !== null && /^\d+$/.test(value) ? Number(value) : undefined)

// Keyed by process: a checkout left for another process must not carry its wait, snapshot or room there
const CensusCheckoutPage = () => {
  const { id = '' } = useParams()
  return <ProcessCensusCheckout key={id} id={id} />
}

const ProcessCensusCheckout = ({ id }: { id: string }) => {
  const { sessionId } = useParams()
  const [searchParams] = useSearchParams()
  // The return URL carries only the session id, so the room the payment was made for comes from storage.
  // Read once on mount: the URL is replaced after the return, and the room must stay the same.
  const [stored] = useState(() => (sessionId === undefined ? null : readStoredPending(id)))
  // The census the refused member was added to: the checkout's way back returns there
  const [censusId] = useState(() => memberDraftCensusId(id))
  const room = stored ?? {
    censusSize: wholeNumber(searchParams.get('size')),
    dueCents: wholeNumber(searchParams.get('due')),
    shortfallCents: wholeNumber(searchParams.get('shortfall')),
  }

  return (
    <CensusCheckout
      processId={id}
      censusSize={room.censusSize}
      dueCents={room.dueCents}
      shortfallCents={room.shortfallCents}
      returned={sessionId !== undefined}
      knownIds={stored?.knownIds}
      knownTopUpIds={stored?.knownTopUpIds}
      topUpAmountCents={stored?.topUpAmountCents}
      redirectStatus={searchParams.get('redirect_status') ?? undefined}
      onBought={() => markMemberDraftBought(id)}
      membersPath={censusId ? membersCensusPath(censusId) : undefined}
    />
  )
}

export default CensusCheckoutPage
