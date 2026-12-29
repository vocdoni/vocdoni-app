import { VocdoniApiError } from '@vocdoni/api-client'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { fireEvent, render, screen, waitFor } from '~src/test-utils'
import { isCertificatePending, storePendingCertificate } from '~queries/signed-certificate'
import { SummaryDownloads } from './SummaryDownloads'
import type { SummaryModel } from './use-summary-model'

const ID = '6650f0c0c0c0c0c0c0c0c0c0'
const getPrice = vi.hoisted(() => vi.fn())
const buySignedCertificate = vi.hoisted(() => vi.fn())
const download = vi.hoisted(() => vi.fn())
const access = vi.hoisted(() => ({ canTopUp: true }))

vi.mock('@vocdoni/react-components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vocdoni/react-components')>()),
  useElection: () => ({ results: null }),
}))
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({ client: { elections: { getPrice, buySignedCertificate } } }),
}))
vi.mock('~components/Process/VotingReportPdf/VotingReportPdfButton', () => ({
  pendingResultsHint: () => 'pending',
  useVotingReportPdfDownload: () => ({ report: {}, isGenerating: false, download }),
}))
vi.mock('~queries/wallet', () => ({
  WALLET_TOPUP_MIN_CENTS: 100,
  useWalletAccess: () => ({ canView: true, ...access }),
}))
// The real payment needs Stripe: `submit` is where it may redirect away, `confirm` where it says the card was accepted
vi.mock('~components/Wallet/TopUp', () => ({
  WalletTopUpPayment: ({ amountCents, onStart, onDone, onBack }: any) => (
    <div>
      <span>top-up {amountCents}</span>
      <button onClick={() => onStart(amountCents)}>submit</button>
      <button onClick={() => onDone(amountCents)}>confirm</button>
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

const unpaid = { signedCertificatePaid: false, signedCertificateDueCents: 3900, lines: [], totalCents: 0 }
const short = (shortfallCents: number) => new VocdoniApiError(402, null, 'short', 40178, { shortfallCents })
const payButton = () => screen.findByRole('button', { name: 'Pay and download' })
const pdfButton = () => screen.getByRole('button', { name: 'Download the final report in PDF' })

beforeEach(() => {
  getPrice.mockReset().mockResolvedValue(unpaid)
  buySignedCertificate.mockReset().mockResolvedValue({ amountCents: 3900, currency: 'eur' })
  download.mockReset()
  access.canTopUp = true
  sessionStorage.clear()
})

describe('SummaryDownloads, final report', () => {
  it('downloads a paid report without buying it, even when no quote line says so', async () => {
    getPrice.mockResolvedValue({ ...unpaid, signedCertificatePaid: true, signedCertificateDueCents: undefined })
    render(<SummaryDownloads model={model()} />)

    await waitFor(() => expect(pdfButton()).toBeEnabled())
    fireEvent.click(pdfButton())
    expect(download).toHaveBeenCalledTimes(1)
    expect(buySignedCertificate).not.toHaveBeenCalled()
  })

  it('says the price, then pays from the wallet and downloads', async () => {
    render(<SummaryDownloads model={model()} />)

    const button = await payButton()
    expect(screen.getByText('For an audit. €39 from the wallet, VAT excluded.')).toBeInTheDocument()
    expect(buySignedCertificate).not.toHaveBeenCalled()
    fireEvent.click(button)

    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(buySignedCertificate).toHaveBeenCalledTimes(1)
    expect(buySignedCertificate).toHaveBeenCalledWith(ID)
    expect(pdfButton()).toBeEnabled()
  })

  it('offers a top-up for the shortfall and pays once it is credited', async () => {
    buySignedCertificate.mockRejectedValueOnce(short(2900))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    expect(await screen.findByText('top-up 2900')).toBeInTheDocument()
    fireEvent.click(screen.getByText('submit'))
    expect(isCertificatePending(ID)).toBe(true)
    fireEvent.click(screen.getByText('confirm'))

    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(buySignedCertificate).toHaveBeenCalledTimes(2)
    expect(isCertificatePending(ID)).toBe(false)
  })

  it('tops up at least the minimum and forgets the payment when the user goes back', async () => {
    buySignedCertificate.mockRejectedValueOnce(short(40))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    expect(await screen.findByText('top-up 100')).toBeInTheDocument()
    fireEvent.click(screen.getByText('submit'))
    fireEvent.click(screen.getByText('back'))

    expect(isCertificatePending(ID)).toBe(false)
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
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(buySignedCertificate).toHaveBeenCalledTimes(1)
  })

  it.each([
    [40175, { requiredCents: 3900, availableCents: 1000 }, /integrator wallet has €10, but the final report costs €39/],
    [40183, undefined, /would exceed the spend cap/],
  ])('explains a managed organization its refusal (%s)', async (code, data, message) => {
    buySignedCertificate.mockRejectedValue(new VocdoniApiError(402, null, 'refused', code, data))
    render(<SummaryDownloads model={model()} />)

    fireEvent.click(await payButton())
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(download).not.toHaveBeenCalled()
  })

  it('does not let a manager pay', async () => {
    access.canTopUp = false
    render(<SummaryDownloads model={model()} />)

    expect(await screen.findByText('Not paid yet. Only admins can pay for it.')).toBeInTheDocument()
    expect(pdfButton()).toBeDisabled()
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
})
