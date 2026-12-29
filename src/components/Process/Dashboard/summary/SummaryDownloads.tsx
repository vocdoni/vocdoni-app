import { Box, Button, Card, Flex, Icon, Text } from '@chakra-ui/react'
import { useElection } from '@vocdoni/react-components'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  pendingResultsHint,
  useVotingReportPdfDownload,
} from '~components/Process/VotingReportPdf/VotingReportPdfButton'
import { WalletTopUpPayment } from '~components/Wallet/TopUp'
import { useVoteText } from '~i18n/use-vote-text'
import { DownloadFileIcon } from '~theme/icons'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { currency } from '~utils/numbers'
import { csvReady, questionTallies, resultsCsvRows, resultsFileName } from './results-csv'
import { SummaryCardHeader } from './SummaryCardHeader'
import { useReportPurchase } from './use-report-purchase'
import type { SummaryModel } from './use-summary-model'

type RowProps = { title: string; note: string; action: ReactNode }

const DownloadRow = ({ title, note, action }: RowProps) => (
  <Card.Body py='3'>
    <Flex align='center' gap='3'>
      <Box flex='1' minW='0'>
        <Text fontWeight='medium-plus'>{title}</Text>
        <Text textStyle='body-sm' color='fg.subtle'>
          {note}
        </Text>
      </Box>
      {action}
    </Flex>
  </Card.Body>
)

/**
 * "Download the results" on a closed vote (boards V4VoteManageAll, V4VoteOne): the tally as a CSV file and the final
 * report as a PDF, which is paid once per vote before it downloads.
 */
export const SummaryDownloads = ({ model }: { model: SummaryModel }) => {
  const { t, i18n } = useTranslation()
  const { text } = useVoteText()
  const titleId = useId()
  const { results } = useElection()
  const { election, state } = model
  const pdf = useVotingReportPdfDownload(election)
  const purchase = useReportPurchase(model, () => void pdf.download())

  if (state !== 'closed') return null

  const ready = csvReady(questionTallies(election, results))

  const downloadCsv = () =>
    downloadTextFile(
      resultsFileName(text(election.title), election.id),
      // Written the way a spreadsheet in the reader's language opens it: separator and decimal mark.
      toCsv(resultsCsvRows(election, results, t, text, model.canManage), csvDialect(i18n.language)),
      'text/csv'
    )

  const reportNote = () => {
    if (purchase.step === 'waiting') {
      return t('votes.downloads.pdf.waiting', {
        defaultValue: 'Confirming your top-up. The report downloads as soon as it is paid.',
      })
    }
    if (purchase.step === 'timeout') {
      return t('votes.downloads.pdf.timeout', {
        defaultValue: 'We could not confirm your top-up yet. If you paid, try again in a few minutes.',
      })
    }
    if (!pdf.report) return pendingResultsHint(t)
    if (purchase.paid || purchase.priceLoading) return t('votes.downloads.pdf.note', { defaultValue: 'For an audit.' })
    if (!purchase.canPay) {
      return t('votes.downloads.pdf.admin_only', { defaultValue: 'Not paid yet. Only admins can pay for it.' })
    }
    if (purchase.dueCents === undefined) {
      return t('votes.downloads.pdf.price_error', { defaultValue: 'We could not check whether it is paid.' })
    }
    return t('votes.downloads.pdf.price', {
      defaultValue: 'For an audit. {{price}} from the wallet, VAT excluded.',
      price: currency(purchase.dueCents),
    })
  }

  const reportAction = () => {
    if (!purchase.paid && !purchase.priceLoading && purchase.canPay) {
      if (purchase.dueCents === undefined) {
        return (
          <Button variant='outline' onClick={purchase.reloadPrice}>
            {t('common.retry', { defaultValue: 'Try again' })}
          </Button>
        )
      }
      return (
        <Button
          variant='outline'
          disabled={!pdf.report || !!purchase.topUp}
          loading={purchase.step === 'buying' || purchase.step === 'waiting'}
          onClick={purchase.pay}
        >
          {t('votes.downloads.pdf.pay', { defaultValue: 'Pay and download' })}
        </Button>
      )
    }
    return (
      <Button
        variant='outline'
        disabled={!pdf.report || !purchase.paid}
        loading={pdf.isGenerating}
        onClick={() => void pdf.download()}
        aria-label={t('votes.downloads.pdf.action', { defaultValue: 'Download the final report in PDF' })}
      >
        <Icon as={DownloadFileIcon} />
        PDF
      </Button>
    )
  }

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={titleId}>
      <SummaryCardHeader id={titleId} title={t('votes.downloads.title', { defaultValue: 'Download the results' })} />
      <DownloadRow
        title={t('votes.downloads.csv.title', { defaultValue: 'Results in CSV' })}
        note={
          ready
            ? t('votes.downloads.csv.note', { defaultValue: 'The result of each option, question by question.' })
            : pendingResultsHint(t)
        }
        action={
          <Button
            variant='outline'
            disabled={!ready}
            onClick={downloadCsv}
            aria-label={t('votes.downloads.csv.action', { defaultValue: 'Download the results in CSV' })}
          >
            <Icon as={DownloadFileIcon} />
            CSV
          </Button>
        }
      />
      <DownloadRow
        title={t('votes.downloads.pdf.title', { defaultValue: 'Final report in PDF' })}
        note={reportNote()}
        action={reportAction()}
      />
      {purchase.topUp && (
        <Card.Body gap='4'>
          <Text>
            {t('votes.downloads.pdf.topup', {
              defaultValue:
                'Your wallet is {{shortfall}} short. Top it up with {{amount}} (VAT excluded) and the report is paid and downloaded.',
              shortfall: currency(purchase.topUp.shortfallCents),
              amount: currency(purchase.topUp.amountCents),
            })}
          </Text>
          <WalletTopUpPayment
            amountCents={purchase.topUp.amountCents}
            onStart={purchase.topUp.onStart}
            onDone={purchase.topUp.onDone}
            onBack={purchase.topUp.onBack}
          />
        </Card.Body>
      )}
    </Card.Root>
  )
}
