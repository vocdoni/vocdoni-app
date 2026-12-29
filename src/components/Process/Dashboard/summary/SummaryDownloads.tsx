import { Alert, Box, Button, Card, Flex, HStack, Icon, Link, Text } from '@chakra-ui/react'
import { useElection } from '@vocdoni/react-components'
import { useId, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router'
import { useVotingReportPdfDownload } from '~components/Process/VotingReportPdf/VotingReportPdfButton'
import { InlineLoader } from '~components/ui/Loader'
import { StatusBadge } from '~components/ui/StatusBadge'
import { WalletTopUpPayment } from '~components/Wallet/TopUp'
import { useVoteText } from '~i18n/use-vote-text'
import { Routes } from '~routes'
import { isLegacyProcess } from '~src/types/voting-process'
import { DownloadFileIcon, WarningIcon } from '~theme/icons'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { currency, currencyExact } from '~utils/numbers'
import { csvReady, questionTallies, resultsCsvRows, resultsFileName } from './results-csv'
import { SummaryCardHeader } from './SummaryCardHeader'
import { useReportPurchase } from './use-report-purchase'
import type { SummaryModel } from './use-summary-model'

const Note = ({ children }: { children: ReactNode }) => (
  <Text textStyle='body-sm' color='fg.subtle'>
    {children}
  </Text>
)

const Waiting = ({ children }: { children: ReactNode }) => (
  <HStack role='status' align='start'>
    <InlineLoader />
    <Text>{children}</Text>
  </HStack>
)

const Problem = ({ status, children }: { status: 'warning' | 'error'; children: ReactNode }) => (
  <Alert.Root status={status} layout='compact' role={status === 'error' ? 'alert' : 'status'}>
    <Alert.Indicator>
      <WarningIcon />
    </Alert.Indicator>
    <Alert.Description>{children}</Alert.Description>
  </Alert.Root>
)

/**
 * "Download the results" of a vote (board V4VoteCert): the tally as a CSV file, free, and the results certificate as a
 * PDF, paid once per vote. Whoever manages the vote can buy it before it closes and download it once the tally is final.
 */
export const SummaryDownloads = ({ model }: { model: SummaryModel }) => {
  const { t, i18n } = useTranslation()
  const { text } = useVoteText()
  const titleId = useId()
  const { results } = useElection()
  const { election, state, canManage } = model
  const pdf = useVotingReportPdfDownload(election, { inlineError: true })
  const purchase = useReportPurchase(model)
  const [toppingUp, setToppingUp] = useState(false)

  const closed = state === 'closed'
  if (!closed && !(canManage && (state === 'live' || state === 'paused'))) return null

  const ready = closed && csvReady(questionTallies(election, results))
  const isFinal = closed && !!pdf.report
  const legacy = isLegacyProcess(election)
  const { paid, sellable, priceLoading, canPay, dueCents, balanceCents, step, topUp } = purchase

  const downloadCsv = () =>
    downloadTextFile(
      resultsFileName(text(election.title), election.id),
      // Written the way a spreadsheet in the reader's language opens it: separator and decimal mark.
      toCsv(resultsCsvRows(election, results, t, text, canManage), csvDialect(i18n.language)),
      'text/csv'
    )

  // One slot for the button of every state, so buying does not drop the keyboard focus
  let button: ReactNode = null
  let badge: ReactNode = dueCents !== undefined && <Text textStyle='figure'>{currencyExact(dueCents)}</Text>
  let lead: ReactNode = null
  let foot: string | undefined

  const paidBadge = (
    <StatusBadge colorPalette='gray'>{t('votes.downloads.pdf.paid', { defaultValue: 'Paid' })}</StatusBadge>
  )

  if (!sellable && !isFinal) {
    badge = paid && !legacy && paidBadge
    lead = (
      <Note>
        {t('votes.downloads.pdf.unavailable', {
          defaultValue: 'There is no certificate for a vote with a canceled question.',
        })}
      </Note>
    )
  } else if (paid) {
    // A legacy vote is free: nobody paid for it
    badge =
      isFinal && !pdf.failed ? (
        <StatusBadge colorPalette='success'>{t('votes.downloads.pdf.ready', { defaultValue: 'Ready' })}</StatusBadge>
      ) : (
        !legacy && paidBadge
      )
    if (!isFinal) {
      lead = (
        <Note>
          {t('votes.downloads.pdf.paid_pending', { defaultValue: 'You can download it once the votes are counted.' })}
        </Note>
      )
    } else {
      if (pdf.isGenerating) {
        lead = <Waiting>{t('votes.downloads.pdf.preparing', { defaultValue: 'Preparing the certificate.' })}</Waiting>
      } else if (pdf.failed) {
        lead = (
          <Problem status='error'>
            <Trans i18nKey='votes.downloads.pdf.failed'>
              We could not generate your certificate.{' '}
              <Link variant='inline' href={`mailto:${import.meta.env.VOCDONI_CONTACT_EMAIL}`}>
                Contact us
              </Link>
              .
            </Trans>
          </Problem>
        )
      }
      button = (
        <Button loading={pdf.isGenerating} onClick={() => void pdf.download()}>
          {!pdf.failed && <Icon as={DownloadFileIcon} />}
          {pdf.failed
            ? t('common.retry', { defaultValue: 'Try again' })
            : t('votes.downloads.pdf.download', { defaultValue: 'Download the PDF' })}
        </Button>
      )
    }
  } else if (priceLoading) {
    badge = <InlineLoader />
  } else if (!canPay) {
    foot = t('votes.downloads.pdf.admin_only', { defaultValue: 'Not paid yet. Only admins can pay for it.' })
  } else if (dueCents === undefined) {
    foot = t('votes.downloads.pdf.price_error', { defaultValue: 'We could not check whether it is paid.' })
    button = (
      <Button variant='outline' onClick={purchase.reloadPrice}>
        {t('common.retry', { defaultValue: 'Try again' })}
      </Button>
    )
  } else if (topUp) {
    lead = (
      <Problem status='warning'>
        {t('votes.downloads.pdf.short', {
          defaultValue: 'Your wallet has {{balance}}. You need {{shortfall}} more to buy the certificate.',
          balance: currencyExact(dueCents - topUp.shortfallCents),
          shortfall: currencyExact(topUp.shortfallCents),
        })}
      </Problem>
    )
    foot = t('votes.downloads.pdf.short_note', {
      defaultValue: 'Nothing has been charged yet. The certificate is paid as soon as the top-up arrives.',
    })
    button = !toppingUp && (
      <Button onClick={() => setToppingUp(true)}>
        {t('votes.downloads.pdf.top_up', { defaultValue: 'Top up the wallet' })}
      </Button>
    )
  } else {
    if (step === 'waiting') {
      lead = (
        <Waiting>
          {t('votes.downloads.pdf.waiting', {
            defaultValue: 'Confirming your top-up. The certificate is paid as soon as it arrives.',
          })}
        </Waiting>
      )
    } else if (step === 'timeout') {
      lead = (
        <Problem status='warning'>
          <Trans i18nKey='votes.downloads.pdf.timeout'>
            We could not confirm your top-up yet. If you paid, try again in a few minutes. If you did not, top up in{' '}
            <Link variant='inline' asChild>
              <RouterLink to={Routes.dashboard.settings.billing}>your wallet</RouterLink>
            </Link>{' '}
            and come back.
          </Trans>
        </Problem>
      )
    }
    if (balanceCents !== undefined) {
      foot = t('votes.downloads.pdf.balance', {
        defaultValue: 'Paid from your wallet, which now has {{balance}}.',
        balance: currencyExact(balanceCents),
      })
    }
    button = (
      <Button
        variant={closed ? 'solid' : 'outline'}
        loading={step === 'buying' || step === 'waiting'}
        onClick={purchase.pay}
      >
        {t('votes.downloads.pdf.buy', {
          defaultValue: 'Buy the certificate for {{price}}',
          price: currencyExact(dueCents),
        })}
      </Button>
    )
  }

  const showsPrice = !paid && sellable && dueCents !== undefined

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={titleId}>
      <SummaryCardHeader id={titleId} title={t('votes.downloads.title', { defaultValue: 'Download the results' })} />
      {closed && !ready && !isFinal && (
        <Card.Body py='3'>
          <Waiting>
            {t('votes.downloads.counting', {
              defaultValue: 'The votes are being counted. This screen updates by itself.',
            })}
          </Waiting>
        </Card.Body>
      )}
      <Card.Body py='3'>
        <Flex align='center' gap='3'>
          <Box flex='1' minW='0'>
            <Text fontWeight='medium-plus'>{t('votes.downloads.csv.title', { defaultValue: 'Results in CSV' })}</Text>
            <Note>
              {ready
                ? t('votes.downloads.csv.note', {
                    defaultValue: 'The result of each option, question by question. Free.',
                  })
                : t('votes.downloads.csv.pending', { defaultValue: 'Available once the votes are counted.' })}
            </Note>
          </Box>
          <Button
            variant='outline'
            disabled={!ready}
            onClick={downloadCsv}
            aria-label={t('votes.downloads.csv.action', { defaultValue: 'Download the results in CSV' })}
          >
            <Icon as={DownloadFileIcon} />
            CSV
          </Button>
        </Flex>
      </Card.Body>
      <Card.Body gap='3'>
        <Flex align='center' justify='space-between' gap='3'>
          <Text fontWeight='medium-plus'>
            {t('votes.downloads.pdf.title', { defaultValue: 'Results certificate' })}
          </Text>
          {badge}
        </Flex>
        {!paid && !topUp && sellable && (
          <Note>
            {t('votes.downloads.pdf.note', {
              defaultValue: 'A PDF with the results and the details of the vote, made for audits.',
            })}
            {!isFinal && canPay && dueCents !== undefined && (
              <>
                {' '}
                {t('votes.downloads.pdf.early', {
                  defaultValue: 'You can buy it now and download it once the votes are counted.',
                })}
              </>
            )}
          </Note>
        )}
        {lead}
        {button && <Flex>{button}</Flex>}
        {showsPrice && (
          <Note>
            {foot} {t('votes.downloads.pdf.vat', { defaultValue: 'VAT excluded.' })}
          </Note>
        )}
        {!showsPrice && foot && <Note>{foot}</Note>}
        {topUp && toppingUp && (
          <>
            <Text>
              {t('votes.downloads.pdf.top_up_amount', {
                defaultValue: 'You will top up {{amount}}, VAT excluded.',
                amount: currency(topUp.amountCents),
              })}
            </Text>
            <WalletTopUpPayment
              amountCents={topUp.amountCents}
              onStart={topUp.onStart}
              onFail={topUp.onFail}
              onDone={() => {
                setToppingUp(false)
                topUp.onDone()
              }}
              onBack={() => {
                setToppingUp(false)
                topUp.onBack()
              }}
            />
          </>
        )}
      </Card.Body>
    </Card.Root>
  )
}
