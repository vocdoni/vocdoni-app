import type { ReactElement } from 'react'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { fireEvent, render as renderBare, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { readPendingCertificate, storePendingCertificate } from '~queries/signed-certificate'
import { SummaryDownloads } from './SummaryDownloads'
import type { SummaryModel } from './use-summary-model'

const ID = '6650f0c0c0c0c0c0c0c0c0c0'
const getPrice = vi.hoisted(() => vi.fn())
const buySignedCertificate = vi.hoisted(() => vi.fn())
const download = vi.hoisted(() => vi.fn())
const access = vi.hoisted(() => ({ canTopUp: true, managed: false }))
const pdf = vi.hoisted((): Record<string, unknown> => ({}))

vi.mock('@vocdoni/react-components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vocdoni/react-components')>()),
  useElection: () => ({ results: null }),
}))
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({ client: { elections: { getPrice, buySignedCertificate } } }),
}))
vi.mock('~components/Process/VotingReportPdf/VotingReportPdfButton', () => ({
  useVotingReportPdfDownload: () => ({ report: {}, isGenerating: false, failed: false, download, ...pdf }),
}))
vi.mock('~queries/wallet', () => ({
  WALLET_TOPUP_MIN_CENTS: 100,
  useWallet: () => ({ data: access.canTopUp && !access.managed ? { balanceCents: 5804 } : undefined }),
  useWalletAccess: () => ({ canView: true, ...access }),
}))
// The real payment needs Stripe: `submit` is where it may redirect away, `confirm` where it says the card was accepted
vi.mock('~components/Wallet/TopUp', () => ({
  WalletTopUpPayment: ({ amountCents, onStart, onFail, onDone, onBack }: any) => (
    <div>
      <span>top-up {amountCents}</span>
      <button onClick={() => onStart(amountCents)}>submit</button>
      <button onClick={() => onDone(amountCents)}>confirm</button>
      <button onClick={onFail}>decline</button>
      <button onClick={onBack}>back</button>
    </div>
  ),
}))

const model = (election: Record<string, unknown> = {}, overrides: Partial<SummaryModel> = {}) =>
  ({
    election: {
      id: ID,
      published: true,
      title: { default: 'Board' },
      questions: [],
      ...election,
    } as unknown as VotingProcessResponse,
    state: 'closed',
    canManage: true,
    ...overrides,
  }) as SummaryModel

const render = (ui: ReactElement) => {
  const view = renderBare(<TestMemoryRouter>{ui}</TestMemoryRouter>)
  return { ...view, rerender: (next: ReactElement) => view.rerender(<TestMemoryRouter>{next}</TestMemoryRouter>) }
}
const unpaid = { signedCertificatePaid: false, signedCertificateDueCents: 3900, lines: [], totalCents: 0 }
const short = (shortfallCents: number) => new VocdoniApiError(402, null, 'short', 40178, { shortfallCents })
const payButton = () => screen.findByRole('button', { name: 'Buy the certificate for €39.00' })
const pdfButton = () => screen.getByRole('button', { name: 'Download the PDF' })

beforeEach(() => {
  getPrice.mockReset().mockResolvedValue(unpaid)
  buySignedCertificate.mockReset().mockResolvedValue({ amountCents: 3900, currency: 'eur' })
  download.mockReset()
  access.canTopUp = true
  access.managed = false
  for (const key of Object.keys(pdf)) delete pdf[key]
  sessionStorage.clear()
})

describe('SummaryDownloads, results certificate', () => {
  it('downloads a paid report without buying it, even when no quote line says so', async () => {
    getPrice.mockResolvedValue({ ...unpaid, signedCertificatePaid: true, signedCertificateDueCents: undefined })
    render(<SummaryDownloads model={model()} />)

    await waitFor(() => expect(pdfButton()).toBeEnabled())
    fireEvent.click(pdfButton())
    expect(download).toHaveBeenCalledTimes(1)
    expect(buySignedCertificate).not.toHaveBeenCalled()
  })

  it('says the price and the balance, then pays from the wallet and offers the download', async () => {
    render(<SummaryDownloads model={model()} />)

    const button = await payButton()
    expect(screen.getByText('Paid from your wallet, which now has €58.04. VAT excluded.')).toBeInTheDocument()
    expect(buySignedCertificate).not.toHaveBeenCalled()
    fireEvent.click(button)

    await waitFor(() => expect(pdfButton()).toBeEnabled())
    expect(buySignedCertificate).toHaveBeenCalledTimes(1)
    expect(buySignedCertificate).toHaveBeenCalledWith(ID)
  })

  it('offers a top-up for the shortfall and pays once it is credited', async () => {
    buySignedCertificate.mockRejectedValueOnce(short(2900))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    expect(
      await screen.findByText('Your wallet has €10.00. You need €29.00 more to buy the certificate.')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Top up the wallet' }))
    expect(screen.getByText('top-up 2900')).toBeInTheDocument()
    fireEvent.click(screen.getByText('submit'))
    expect(readPendingCertificate(ID)).toBe('submitted')
    fireEvent.click(screen.getByText('confirm'))

    await waitFor(() => expect(pdfButton()).toBeEnabled())
    expect(buySignedCertificate).toHaveBeenCalledTimes(2)
    expect(readPendingCertificate(ID)).toBeUndefined()
  })

  it('tops up at least the minimum and forgets the payment when the user goes back', async () => {
    buySignedCertificate.mockRejectedValueOnce(short(40))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Top up the wallet' }))
    expect(screen.getByText('top-up 100')).toBeInTheDocument()
    fireEvent.click(screen.getByText('submit'))
    fireEvent.click(screen.getByText('back'))

    expect(readPendingCertificate(ID)).toBeUndefined()
    expect(await payButton()).toBeEnabled()
  })

  it('resumes the purchase on the return of a redirect, only for the vote whose top-up was submitted', async () => {
    storePendingCertificate('6650f0c0c0c0c0c0c0c0c0c1')
    const { unmount } = render(<SummaryDownloads model={model()} />)
    await payButton()
    expect(buySignedCertificate).not.toHaveBeenCalled()
    unmount()

    storePendingCertificate(ID)
    render(<SummaryDownloads model={model()} />)
    await waitFor(() => expect(pdfButton()).toBeEnabled())
    expect(buySignedCertificate).toHaveBeenCalledTimes(1)
  })

  it.each([
    [40175, { requiredCents: 3900, availableCents: 1000 }, /integrator wallet has €10, but the certificate costs €39/],
    [40183, undefined, /would exceed the spend cap/],
  ])('explains a managed organization its refusal (%s)', async (code, data, message) => {
    buySignedCertificate.mockRejectedValue(new VocdoniApiError(402, null, 'refused', code, data))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download the PDF' })).not.toBeInTheDocument()
  })

  it('does not let a manager pay', async () => {
    access.canTopUp = false
    render(<SummaryDownloads model={model()} />)

    expect(await screen.findByText(/Only admins can pay for it\. VAT excluded\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /certificate|PDF/ })).not.toBeInTheDocument()
  })

  it('gives viewers a paid report without reading the price', () => {
    access.canTopUp = false
    render(<SummaryDownloads model={model({ addOns: { signedCertificate: true } }, { canManage: false })} />)

    expect(pdfButton()).toBeEnabled()
    expect(getPrice).not.toHaveBeenCalled()
  })

  it('keeps the report of a legacy vote free, as it cannot be sold', () => {
    render(<SummaryDownloads model={model({ legacy: true })} />)

    expect(pdfButton()).toBeEnabled()
    expect(getPrice).not.toHaveBeenCalled()
  })

  it('offers a retry when the price cannot be read', async () => {
    getPrice.mockRejectedValueOnce(new Error('down'))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await payButton()).toBeEnabled()
  })

  it.each(['live', 'paused'] as const)('sells it ahead on a %s vote, and holds the download', async (state) => {
    pdf.report = null
    render(<SummaryDownloads model={model({}, { state })} />)

    fireEvent.click(await payButton())
    expect(await screen.findByText('You can download it once the votes are counted.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download the PDF' })).not.toBeInTheDocument()
    expect(screen.queryByText(/being counted/)).not.toBeInTheDocument()
  })

  it('says a closed vote is still being counted', async () => {
    pdf.report = null
    render(<SummaryDownloads model={model()} />)

    expect(screen.getByText(/being counted/)).toBeInTheDocument()
    expect(await payButton()).toBeEnabled()
  })

  it.each([
    ['canceled', true],
    ['ready', true],
    ['live', false],
  ] as const)('does not show on a %s vote (manager: %s)', (state, canManage) => {
    render(<SummaryDownloads model={model({}, { state, canManage })} />)

    expect(screen.queryByRole('region', { name: 'Download the results' })).not.toBeInTheDocument()
    expect(getPrice).not.toHaveBeenCalled()
  })

  it('explains a paid certificate that could not be generated, with a retry', () => {
    pdf.failed = true
    render(<SummaryDownloads model={model({ addOns: { signedCertificate: true } })} />)

    expect(screen.getByRole('alert')).toHaveTextContent('We could not generate your certificate. Contact us.')
    expect(screen.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', expect.stringMatching(/^mailto:/))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(download).toHaveBeenCalledTimes(1)
    expect(buySignedCertificate).not.toHaveBeenCalled()
  })

  const openTopUp = async () => {
    fireEvent.click(await payButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Top up the wallet' }))
    fireEvent.click(screen.getByText('submit'))
  }

  it('does not buy anything on the next visit after a declined card', async () => {
    buySignedCertificate.mockRejectedValueOnce(short(2900))
    const { unmount } = render(<SummaryDownloads model={model()} />)
    await openTopUp()
    fireEvent.click(screen.getByText('decline'))
    unmount()

    render(<SummaryDownloads model={model()} />)
    expect(await payButton()).toBeEnabled()
    expect(buySignedCertificate).toHaveBeenCalledTimes(1)
  })

  it('resumes the purchase when the page is left while the top-up is being confirmed', async () => {
    buySignedCertificate.mockRejectedValue(short(2900))
    const { unmount } = render(<SummaryDownloads model={model()} />)
    await openTopUp()
    fireEvent.click(screen.getByText('confirm'))
    expect(await screen.findByText(/Confirming your top-up/)).toBeInTheDocument()
    unmount()

    buySignedCertificate.mockResolvedValue({ amountCents: 3900, currency: 'eur' })
    render(<SummaryDownloads model={model()} />)
    await waitFor(() => expect(pdfButton()).toBeEnabled())
    expect(readPendingCertificate(ID)).toBeUndefined()
  })

  it('never asks for a second top-up after a timeout: a wallet still short waits again', async () => {
    storePendingCertificate(ID, 'timeout')
    buySignedCertificate.mockRejectedValue(short(2900))
    render(<SummaryDownloads model={model()} />)

    expect(await screen.findByText(/could not confirm your top-up yet/)).toBeInTheDocument()
    const button = await payButton()
    expect(buySignedCertificate).not.toHaveBeenCalled()
    fireEvent.click(button)

    expect(await screen.findByText(/Confirming your top-up/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Top up the wallet' })).not.toBeInTheDocument()
  })

  it.each([
    ['card form', async () => openTopUp(), /top-up 2900|You need/],
    ['timeout note', async () => undefined, /could not confirm/],
  ])('drops the %s once someone else pays', async (name, start, leftover) => {
    if (name === 'timeout note') storePendingCertificate(ID, 'timeout')
    buySignedCertificate.mockRejectedValue(short(2900))
    const view = render(<SummaryDownloads model={model()} />)
    await start()
    expect((await screen.findAllByText(leftover)).length).toBeGreaterThan(0)

    view.rerender(<SummaryDownloads model={model({ addOns: { signedCertificate: true } })} />)
    expect(pdfButton()).toBeEnabled()
    expect(screen.queryByText(leftover)).not.toBeInTheDocument()
    expect(readPendingCertificate(ID)).toBeUndefined()
  })

  it('stops the purchase when the vote is canceled while the top-up is being confirmed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    buySignedCertificate.mockRejectedValue(short(2900))
    const view = render(<SummaryDownloads model={model({}, { state: 'live' })} />)
    await openTopUp()
    fireEvent.click(screen.getByText('confirm'))
    await screen.findByText(/Confirming your top-up/)
    view.rerender(<SummaryDownloads model={model({}, { state: 'canceled' })} />)
    buySignedCertificate.mockClear()

    await vi.advanceTimersByTimeAsync(10_000)
    vi.useRealTimers()
    expect(buySignedCertificate).not.toHaveBeenCalled()
    expect(readPendingCertificate(ID)).toBeUndefined()
  })

  it('does not resume the purchase of a vote canceled since', () => {
    storePendingCertificate(ID)
    render(<SummaryDownloads model={model({}, { state: 'canceled' })} />)

    expect(buySignedCertificate).not.toHaveBeenCalled()
    expect(readPendingCertificate(ID)).toBeUndefined()
  })

  it.each(['live', 'closed'] as const)('sells nothing on a %s vote with a canceled question', (state) => {
    pdf.report = null
    const questions = [{ status: 'RESULTS' }, { status: 'CANCELED' }]
    render(<SummaryDownloads model={model({ questions }, { state })} />)

    expect(screen.getByText('There is no certificate for a vote with a canceled question.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /certificate/ })).not.toBeInTheDocument()
    expect(getPrice).not.toHaveBeenCalled()
  })

  it('links the wallet when the top-up could not be confirmed', async () => {
    storePendingCertificate(ID, 'timeout')
    render(<SummaryDownloads model={model()} />)

    expect(await screen.findByRole('link', { name: 'your wallet' })).toHaveAttribute('href', '/admin/settings/billing')
  })

  it('says VAT is excluded to an organization with no wallet of its own', async () => {
    access.managed = true
    render(<SummaryDownloads model={model()} />)

    await payButton()
    expect(screen.getByText('VAT excluded.')).toBeInTheDocument()
  })

  it('does not call a free legacy report paid', () => {
    pdf.report = null
    render(<SummaryDownloads model={model({ legacy: true })} />)

    expect(screen.getByText('Results certificate')).toBeInTheDocument()
    expect(screen.queryByText('Paid')).not.toBeInTheDocument()
  })

  it('closes the card form when a question is canceled', async () => {
    buySignedCertificate.mockRejectedValue(short(2900))
    const view = render(<SummaryDownloads model={model({}, { state: 'live' })} />)
    fireEvent.click(await payButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Top up the wallet' }))
    expect(screen.getByText('top-up 2900')).toBeInTheDocument()

    pdf.report = null
    view.rerender(<SummaryDownloads model={model({ questions: [{ status: 'CANCELED' }] }, { state: 'live' })} />)
    expect(screen.queryByText('top-up 2900')).not.toBeInTheDocument()
  })

  it.each(['submitted', 'timeout'] as const)('keeps a %s top-up in mind while the vote reads as ready', (pending) => {
    storePendingCertificate(ID, pending)
    render(<SummaryDownloads model={model({}, { state: 'ready' })} />)

    expect(readPendingCertificate(ID)).toBe(pending)
    expect(buySignedCertificate).not.toHaveBeenCalled()
  })

  it('still says a certificate was paid when a question is canceled', () => {
    pdf.report = null
    const election = { addOns: { signedCertificate: true }, questions: [{ status: 'CANCELED' }] }
    render(<SummaryDownloads model={model(election)} />)

    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText(/There is no certificate/)).toBeInTheDocument()
  })
})
