import { render, screen } from '~src/test-utils'
import { MetadataVerificationContext, type MetadataVerificationContextValue } from './context'
import { VoteGateNotice } from './VoteGateNotice'

const withGate = (gate: MetadataVerificationContextValue['gate']) => {
  const value: MetadataVerificationContextValue = {
    enabled: true,
    source: 'saas',
    pending: gate === 'pending',
    failed: false,
    gate,
    srcFor: (url) => url,
  }
  render(
    <MetadataVerificationContext.Provider value={value}>
      <VoteGateNotice />
    </MetadataVerificationContext.Provider>
  )
}

describe('VoteGateNotice', () => {
  it('says the ballot is being checked while the check runs', () => {
    withGate('pending')

    expect(screen.getByRole('status')).toHaveTextContent('Checking the ballot content before you vote…')
  })

  it('explains a ballot that does not match what was committed', () => {
    withGate('blocked')

    expect(screen.getByRole('alert')).toHaveTextContent(/doesn't match what the organizer committed/)
  })

  it('says nothing once the ballot is verified, or outside a provider', () => {
    withGate('allowed')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
