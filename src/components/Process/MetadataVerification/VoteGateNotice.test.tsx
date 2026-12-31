import { fireEvent, render, screen } from '~src/test-utils'
import { MetadataVerificationContext, type MetadataVerificationContextValue } from './context'
import { VoteGateNotice } from './VoteGateNotice'

const withGate = (gate: MetadataVerificationContextValue['gate'], retry = () => {}, checking = false) => {
  const value: MetadataVerificationContextValue = {
    enabled: true,
    source: 'saas',
    pending: gate === 'pending',
    checking,
    failed: false,
    gate,
    retry,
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

  it('tells a ballot that could not be checked from a mismatch, and checks it again', () => {
    const retry = vi.fn()
    withGate('unverified', retry)

    expect(screen.getByRole('alert')).toHaveTextContent(/could not be checked/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
  })

  it('shows the retry running instead of accepting more clicks', () => {
    const retry = vi.fn()
    withGate('unverified', retry, true)

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toBeDisabled()
    expect(retry).not.toHaveBeenCalled()
  })

  it('asks to contact the organizer when part of the ballot can never be checked', () => {
    withGate('uncheckable')

    expect(screen.getByRole('alert')).toHaveTextContent(/can't be checked in the browser/)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says nothing once the ballot is verified, or outside a provider', () => {
    withGate('allowed')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
