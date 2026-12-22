import { Box, Button, HStack, Icon, Text } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { resolveEndDate } from '@vocdoni/api-client'
import { useOrganization } from '@vocdoni/react-components'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { DownloadFileIcon } from '~theme/icons'

import { useToast } from '~components/Toast'
import { Tooltip } from '~components/ui/Tooltip'
import { QueryKeys } from '~queries/keys'
import { resolveActiveLanguage } from '~i18n/active-language'
import { fetchOnChainEndDate, getEarlyEndDate } from '~queries/process-end-date'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'

import {
  getDefaultText,
  getReportContext,
  getReportElection,
  isVotingReportPending,
  resolveReportElection,
  resolveReportResults,
  useOptionalElectionContext,
  type ElectionLike,
} from './certificate-data'
import { buildVotingReport } from './report'

export type { ElectionLike } from './certificate-data'

/** Shared by the button and the menu item so the disabled state explains itself the same way. */
export const pendingResultsHint = (t: TFunction) =>
  t('process_pdf.pending_results', {
    defaultValue: 'The report will be available once the voting process has computed all its results.',
  })

export type VotingReportPdfProps = {
  election?: ElectionLike
}

const sanitizeFileName = (value: string) =>
  value
    // "Ordinària" is "ordinaria", not "ordin-ria".
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export const useVotingReportPdfDownload = (election?: ElectionLike) => {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { organization } = useOrganization()
  const { client } = useApiClient()
  const queryClient = useQueryClient()
  const electionContext = useOptionalElectionContext()
  // Announced while the tallies are still being computed: the control shows, disabled, instead of
  // appearing out of nowhere once the results land.
  const isPendingResults = isVotingReportPending(getReportElection(electionContext, election))
  const report = getReportContext(electionContext, election)
  const [isGenerating, setIsGenerating] = useState(false)

  const download = async () => {
    if (!report || isGenerating) return

    setIsGenerating(true)
    // The renderer chunk loads while the process and tallies are re-read; the button already shows its
    // loading state. The rejection is handled where the promise is awaited, not here.
    const rendererPromise = import('./render-report')
    rendererPromise.catch(() => undefined)
    try {
      // Always re-read the process and its tallies here instead of certifying the election context's
      // cached copies, which can be a poll behind (list rows never poll). A copy is only the fallback
      // for a failed read, and only with every tally final.
      const election = await resolveReportElection(client, report.election)
      const results = await resolveReportResults(client, election, report.results)
      // Without the chain, the end the backend recorded: a vote ended early must not read as run to its schedule.
      const endedAt = (await fetchOnChainEndDate(election)) ?? resolveEndDate(election)

      // Push both back into the queries the ElectionProvider observes so the dashboard shows the
      // same numbers the report just certified, instead of waiting out the rest of the poll interval.
      if (election !== report.election) queryClient.setQueryData(QueryKeys.election.process(election.id), election)
      queryClient.setQueryData(QueryKeys.election.results(election.id), results)
      const votingReport = buildVotingReport({
        election,
        results,
        closedEarly: getEarlyEndDate(election, endedAt),
        organizationName: getDefaultText(organization?.name) || undefined,
        issuedAt: new Date(),
      })

      const { renderVotingReportPdf } = await rendererPromise
      const blob = await renderVotingReportPdf(votingReport, { t, language: resolveActiveLanguage(i18n) ?? 'en' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${sanitizeFileName(getDefaultText(election.title) || 'voting-certificate')}-${sanitizeFileName(election.id)}.pdf`
      anchor.rel = 'noopener noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      trackAnalyticsEvent({ name: AnalyticsEvents.PdfReportDownloaded, props: { election_id: election.id } })
    } catch {
      toast({
        title: t('process_pdf.download_error', { defaultValue: 'Could not generate the PDF report' }),
        type: 'error',
        duration: 5000,
        isClosable: true,
      })
    } finally {
      setIsGenerating(false)
    }
  }

  return { download, isGenerating, report, isPendingResults }
}

export const VotingReportPdfButton = ({ election }: VotingReportPdfProps) => {
  const { t } = useTranslation()
  const { download, isGenerating, report, isPendingResults } = useVotingReportPdfDownload(election)

  if (!report) {
    if (!isPendingResults) return null

    return (
      <Tooltip content={pendingResultsHint(t)} showArrow>
        {/* The wrapper carries the hover: a disabled button fires no pointer events of its own. */}
        <Box w='full'>
          <Button disabled variant='outline' colorPalette='gray' w='full' size='sm' justifyContent='start'>
            <HStack gap='2'>
              <Icon as={DownloadFileIcon} />
              <Text as='span'>{t('process_pdf.download', { defaultValue: 'Election report (PDF)' })}</Text>
            </HStack>
          </Button>
        </Box>
      </Tooltip>
    )
  }

  return (
    <Button
      variant='outline'
      colorPalette='gray'
      w='full'
      size='sm'
      justifyContent='start'
      loading={isGenerating}
      loadingText={t('process_pdf.downloading', { defaultValue: 'Generating PDF' })}
      onClick={download}
    >
      <HStack gap='2'>
        <Icon as={DownloadFileIcon} />
        <Text as='span'>{t('process_pdf.download', { defaultValue: 'Election report (PDF)' })}</Text>
      </HStack>
    </Button>
  )
}
