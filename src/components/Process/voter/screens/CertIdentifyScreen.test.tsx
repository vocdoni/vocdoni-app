import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import type { CertAuthFailure, CertAuthStatus, CertAuthValue } from '@vocdoni/react-components'
import i18n from 'i18next'
import { renderToString } from 'react-dom/server'
import { AllProviders, mockUseElection } from '~src/test-utils'
import { resetReactProvidersMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { VoterFlowContext } from '../flow-context'
import { renderWithFlow, testElection, testFacts, testFlow } from '../test-flow'
import { initialVoterState } from '../voter-flow'
import { CertIdentifyScreen } from './CertIdentifyScreen'

const csp = vi.hoisted(() => ({
  context: {
    authFields: ['nationalId'] as string[],
    twoFaFields: [] as string[],
    setAuthData: vi.fn(),
    setCurrentStep: vi.fn(),
  },
}))
vi.mock('~components/Process/voter/csp/CspStepsProvider', () => ({
  useCspAuthContext: () => csp.context,
  useOptionalCspAuthContext: () => csp.context,
}))

// The certificate sign-in itself is the SDK's (useCertAuth, tested there); the screen shows the values it is given.
const cert = vi.hoisted(() => ({ start: vi.fn(), redeem: vi.fn(), reset: vi.fn(), useCertAuth: vi.fn() }))

const PID = 'p1'
const GATEWAY = 'https://cert.test:15140'
const appEnv = { CERT_GATEWAY_URL: GATEWAY, LANGUAGES: { en: 'English', es: 'Español' } }

const certValue = (over: Partial<CertAuthValue> = {}): CertAuthValue => ({
  enabled: true,
  available: true,
  ready: true,
  status: 'idle' as CertAuthStatus,
  error: null,
  inApp: null,
  pageUrl: null,
  androidIntentUrl: null,
  unanswered: false,
  twoFaFields: [],
  contact: {},
  start: cert.start,
  redeem: cert.redeem,
  reset: cert.reset,
  ...over,
})

/** A failure of the SDK's sign-in: the gateway's answer, or a redeem or start that failed. */
const failureOf = (over: Partial<CertAuthFailure>): CertAuthFailure => ({
  source: 'gateway',
  code: 'x',
  canRetry: true,
  ...over,
})

const certElection = () =>
  testElection({ census: { authFields: ['nationalId'], twoFaFields: [], certAuth: true, weighted: false } })

const flowFor = (over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({
    election: certElection(),
    facts: testFacts({ connected: false }),
    ...over,
  })

const renderScreen = ({
  notice,
  flow = flowFor(),
}: {
  notice?: 'sessionExpired'
  flow?: ReturnType<typeof flowFor>
} = {}) => renderWithFlow(<CertIdentifyScreen notice={notice} />, flow, { appEnv })

/** The SDK's sign-in state the screen is shown with. */
const showCert = (over: Partial<CertAuthValue> = {}) => {
  cert.useCertAuth.mockReturnValue(certValue(over))
  setReactProvidersMock({ useCertAuth: cert.useCertAuth })
}

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', `/en/processes/${PID}`)
  csp.context.twoFaFields = []
  csp.context.setAuthData.mockReset()
  csp.context.setCurrentStep.mockReset()
  cert.start.mockReset().mockResolvedValue(undefined)
  cert.redeem.mockReset().mockResolvedValue({})
  cert.reset.mockReset()
  cert.useCertAuth.mockReset()
  setReactProvidersMock({
    useElection: () =>
      mockUseElection({ election: { id: PID, census: { certAuth: true, authFields: ['nationalId'] } } }),
  })
  showCert()
})
afterEach(() => {
  vi.restoreAllMocks()
  resetReactProvidersMock()
})

describe('certificate identify screen', () => {
  it('asks for no National ID: the terms and the certificate button only', () => {
    renderScreen()

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(document.querySelector('input[name="nationalId"]')).toBeNull()
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeEnabled()
    expect(screen.getByRole('checkbox', { hidden: true })).toBeInTheDocument()
  })

  it('shows the welcome lead and the agenda above the help line', () => {
    renderScreen()

    const agenda = screen.getByRole('list', { name: 'voter.agenda' })
    expect(screen.getByText('voter.welcome.lead')).toBeInTheDocument()
    expect(agenda).toHaveTextContent('Question 1')
    expect(agenda).toHaveTextContent('Question 2')
    const help = screen.getByText('voter.identify.cert_help')
    expect(agenda.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('needs the terms before the gateway: without them it names the requirement, with them it starts the login', async () => {
    renderScreen()

    fireEvent.click(screen.getByRole('button', { name: 'csp.cert.start' }))
    expect(await screen.findByText('voter.identify.terms_required')).toBeInTheDocument()
    expect(cert.start).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: 'csp.cert.start' }))
    await waitFor(() => expect(cert.start).toHaveBeenCalledTimes(1))
  })

  it('gives the SDK the gateway, the voting page and the language of the screen', async () => {
    await act(() => i18n.changeLanguage('es'))
    try {
      renderScreen()
    } finally {
      await act(() => i18n.changeLanguage('en'))
    }

    expect(cert.useCertAuth).toHaveBeenCalledWith(
      expect.objectContaining({ gatewayUrl: GATEWAY, returnUrl: `/es/processes/${PID}`, language: 'es' })
    )
  })

  it('gives the SDK the English voting page under its language prefix, as the start did before', () => {
    renderScreen()

    expect(cert.useCertAuth).toHaveBeenCalledWith(
      expect.objectContaining({ gatewayUrl: GATEWAY, returnUrl: `/en/processes/${PID}`, language: 'en' })
    )
  })

  it('is unavailable, with no button, when the gateway is not configured', () => {
    showCert({ available: false })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent('csp.cert.unavailable')
    expect(screen.queryByRole('button', { name: 'csp.cert.start' })).not.toBeInTheDocument()
  })

  it('in an in-app browser: explains why, offers the link and no certificate button', () => {
    showCert({ inApp: 'ios' })
    renderScreen()

    expect(screen.getByText('csp.cert.in_app.explanation')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'csp.cert.start' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'csp.cert.in_app.open' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.copy_link' })).toBeInTheDocument()
  })

  it('in an Android in-app browser: also offers the intent link to the browser', () => {
    showCert({ inApp: 'android' })
    renderScreen()

    expect(screen.getByRole('link', { name: 'csp.cert.in_app.open' })).toHaveAttribute(
      'href',
      `intent://${window.location.host}${window.location.pathname}#Intent;scheme=https;end`
    )
  })

  it('after a login that never came back: says the certificate page did not load', () => {
    showCert({ unanswered: true })
    renderScreen()

    expect(screen.getByText('csp.cert.not_loaded')).toBeInTheDocument()
  })

  it('a failed start keeps the start available, and says so', async () => {
    showCert({ error: failureOf({ source: 'start', code: 'start_failed' }) })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't sign you in with your certificate.")
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeEnabled()
  })

  it('a sticky code: the message, a new start and the restart hint', () => {
    showCert({ error: failureOf({ code: 'expired', kind: 'sticky' }) })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent('This certificate has expired.')
    expect(screen.getByRole('button', { name: 'csp.cert.retry' })).toBeInTheDocument()
    expect(screen.getByText('csp.cert.restart_browser')).toBeInTheDocument()
  })

  it('a process-level code offers no retry, since another certificate cannot help', () => {
    showCert({ error: failureOf({ code: 'process_not_open', kind: 'process', canRetry: false }) })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent("This vote can't be accessed with a certificate right now.")
    expect(screen.queryByRole('button', { name: 'csp.cert.retry' })).not.toBeInTheDocument()
    expect(screen.queryByText('csp.cert.restart_browser')).not.toBeInTheDocument()
  })

  it('a retryable code offers a retry that starts the login again', async () => {
    showCert({ error: failureOf({ code: 'internal', kind: 'retryable' }) })
    renderScreen()

    fireEvent.click(screen.getByRole('button', { name: 'csp.cert.retry' }))
    await waitFor(() => expect(cert.start).toHaveBeenCalledTimes(1))
  })

  it('no_certificate in a normal browser: asks for the link on another device, and offers a new start too', () => {
    showCert({ error: failureOf({ code: 'no_certificate', kind: 'sticky' }) })
    renderScreen()

    expect(screen.getByText('csp.cert.other_device')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.copy_link' })).toBeInTheDocument()
    expect(screen.getByText('csp.cert.restart_browser')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.retry' })).toBeInTheDocument()
  })

  it('no_certificate in an in-app browser: says to open the link in the browser, not to restart it', () => {
    showCert({
      inApp: 'ios',
      error: failureOf({ code: 'no_certificate', kind: 'sticky', canRetry: false }),
    })
    renderScreen()

    expect(screen.getByText('csp.cert.in_app.explanation')).toBeInTheDocument()
    expect(screen.queryByText('csp.cert.restart_browser')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'csp.cert.retry' })).not.toBeInTheDocument()
  })

  it('a mismatch brings the start back, with the terms', () => {
    showCert({ error: failureOf({ source: 'mismatch', code: 'mismatch' }) })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent("Your certificate sign-in didn't finish in this tab.")
    expect(screen.getByRole('checkbox', { hidden: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeInTheDocument()
  })

  it('an error ends with the organisation to contact and the support reference', () => {
    const reference = '0123456789abcdef0123456789abcdef'
    showCert({ error: failureOf({ code: 'revoked', kind: 'sticky', ref: reference }) })
    renderScreen()

    // the support reference is interpolated by the translation; the test catalogue has keys only
    expect(screen.getByText(/csp\.cert\.contact_organization/)).toHaveTextContent('csp.cert.reference')
  })

  it('with 2FA the contact being sent keeps the contact step, with its help and a loading Continue', () => {
    csp.context.twoFaFields = ['email']
    showCert({ status: 'redeeming' })
    renderScreen()

    expect(screen.getByRole('textbox', { name: /Email/ })).toBeInTheDocument()
    expect(screen.getByText('csp.contact_match_help')).toBeInTheDocument()
    expect(screen.getByText('voter.identify.cert_contact_help')).toBeInTheDocument()
    expect(screen.queryByText('csp.cert.signing_in')).not.toBeInTheDocument()
  })

  it('a 2FA contact stays loading while it is being sent', async () => {
    csp.context.twoFaFields = ['email']
    cert.redeem.mockReturnValue(new Promise(() => {}))
    showCert({ status: 'contact' })
    renderScreen()

    const continueButton = screen.getByRole('button', { name: 'voter.continue' })
    fireEvent.change(screen.getByRole('textbox', { name: /Email/ }), { target: { value: 'voter@example.com' } })
    fireEvent.click(continueButton)

    await waitFor(() => expect(continueButton).toHaveAttribute('data-loading'))
  })

  it('an auth-only code being redeemed is announced', () => {
    showCert({ status: 'redeeming' })
    renderScreen()

    expect(screen.getByRole('status')).toHaveTextContent('csp.cert.signing_in')
  })

  it('a refused auth-only code asks to sign in again, never "not in the census"', () => {
    showCert({ error: failureOf({ source: 'redeem', code: 'code_refused', canRetry: true }) })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent('csp.cert.errors.code_refused')
    expect(screen.queryByText(/not listed in the census/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeInTheDocument()
  })

  it('with 2FA the contact goes with the code, then the code step is due', async () => {
    csp.context.twoFaFields = ['email']
    showCert({ status: 'contact' })
    renderScreen()

    expect(cert.redeem).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('textbox', { name: /Email/ }), { target: { value: ' voter@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: 'voter.continue' }))

    await waitFor(() => expect(cert.redeem).toHaveBeenCalledWith({ email: 'voter@example.com', phone: undefined }))
    expect(csp.context.setAuthData).toHaveBeenCalledWith({ email: 'voter@example.com', phone: undefined })
    expect(csp.context.setCurrentStep).toHaveBeenCalledWith(1)
  })

  it('with 2FA a refused code names the contact and offers a new sign-in, keeping no code step', async () => {
    csp.context.twoFaFields = ['email']
    showCert({
      status: 'contact',
      error: failureOf({ source: 'redeem', code: 'code_refused_contact', canRetry: true }),
    })
    renderScreen()

    expect(screen.getByRole('alert')).toHaveTextContent('csp.cert.errors.code_refused_contact')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeInTheDocument()
  })

  it('with 2FA a contact the SDK refuses does not go on, and the voter starts again', async () => {
    csp.context.twoFaFields = ['email']
    cert.redeem.mockResolvedValue(null)
    showCert({ status: 'contact' })
    const view = renderScreen()

    fireEvent.change(screen.getByRole('textbox', { name: /Email/ }), { target: { value: 'voter@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'voter.continue' }))
    await waitFor(() => expect(cert.redeem).toHaveBeenCalledTimes(1))
    expect(csp.context.setCurrentStep).not.toHaveBeenCalled()

    // the SDK keeps the refusal as a redeem failure, which the screen renders on its next state
    showCert({
      status: 'contact',
      error: failureOf({ source: 'redeem', code: 'code_refused_contact', canRetry: true }),
    })
    view.rerender(<CertIdentifyScreen />)
    expect(screen.getByRole('alert')).toHaveTextContent('csp.cert.errors.code_refused_contact')
    expect(screen.getByRole('button', { name: 'csp.cert.start' })).toBeInTheDocument()
    expect(csp.context.setCurrentStep).not.toHaveBeenCalled()
  })

  it('shows the live count link on a vote that shows its results, and not on a secret one until it ends', () => {
    const open = renderScreen()
    expect(screen.getByTestId('voter-show-results')).toBeInTheDocument()
    open.unmount()

    const secret = renderScreen({ flow: flowFor({ facts: testFacts({ connected: false, secretUntilTheEnd: true }) }) })
    expect(screen.queryByTestId('voter-show-results')).not.toBeInTheDocument()
    secret.unmount()

    renderScreen({ flow: flowFor({ facts: testFacts({ connected: false, resultsShown: false }) }) })
    expect(screen.queryByTestId('voter-show-results')).not.toBeInTheDocument()
  })

  it('says the session expired when the voter is sent back to identify', () => {
    renderScreen({ notice: 'sessionExpired' })
    expect(screen.getByText('voter.identify.session_expired')).toBeInTheDocument()
  })

  it('on a checked receipt it asks the voter to check the vote, with a way back', () => {
    const flow = flowFor({ state: { ...initialVoterState, checkReceipt: true } })
    renderScreen({ flow })
    expect(screen.getByText('voter.results.check_vote')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.back' }))
    expect(flow.leaveReceipt).toHaveBeenCalled()
  })

  it('server-renders the start button off, and reads no browser state until hydration', () => {
    showCert({ ready: false })
    const userAgent = vi.spyOn(navigator, 'userAgent', 'get')
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    const html = renderToString(
      <AllProviders>
        <VoterFlowContext.Provider value={flowFor()}>
          <CertIdentifyScreen />
        </VoterFlowContext.Provider>
      </AllProviders>
    )
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/)
    expect(userAgent).not.toHaveBeenCalled()
    expect(getItem).not.toHaveBeenCalled()
  })
})
