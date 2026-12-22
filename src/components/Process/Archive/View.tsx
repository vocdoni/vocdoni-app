import { Badge, Box, Card, Flex, Heading, HStack, Image, Link, Progress, Text, VStack } from '@chakra-ui/react'
import { SectionHeader } from '~components/ui/SectionHeader'
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon } from '~theme/icons'
import Editor from '~components/Editor'
import { StatusBadge, type StatusBadgeColor } from '~components/ui/StatusBadge'
import { useDateFns } from '~i18n/use-date-fns'
import { useAppEnv } from '~src/app-env'
import { useLocalizedText } from '~src/legacy/use-localized-text'
import type { LegacyElection, LegacyElectionStatus } from '~src/legacy/vochain-archive'
import { explorerElectionUrl } from '@vocdoni/api-client'
import { getVocdoniClientConfig } from '~src/providers/vocdoni-client-config'
import { PageSection } from '~components/ui/PageContainer'

const ElectionStatus = ({ status }: { status: LegacyElectionStatus }) => {
  const { t } = useTranslation()

  const labels: Record<LegacyElectionStatus, string> = {
    UPCOMING: t('process.status.upcoming', { defaultValue: 'Upcoming' }),
    ONGOING: t('process.status.active', { defaultValue: 'Active' }),
    ENDED: t('process.status.ended', { defaultValue: 'Ended' }),
    CANCELED: t('process.status.canceled', { defaultValue: 'Canceled' }),
    PAUSED: t('process.status.paused', { defaultValue: 'Paused' }),
    RESULTS: t('process.status.results', { defaultValue: 'Results available' }),
    PROCESS_UNKNOWN: t('process.status.unknown', { defaultValue: 'Unknown' }),
  }
  const palettes: Partial<Record<LegacyElectionStatus, StatusBadgeColor>> = {
    ONGOING: 'success',
    RESULTS: 'success',
    CANCELED: 'danger',
    PAUSED: 'warning',
  }

  return <StatusBadge colorPalette={palettes[status] ?? 'gray'}>{labels[status]}</StatusBadge>
}

/**
 * Read-only rendering of a finished legacy (vochain archive) election: status,
 * dates, census size, per-choice tallies and an explorer verification link.
 * All archive elections are finished, so this view never needs to vote.
 */
// Two decimals, except a full 100. Kept here: ~utils/numbers loads ~i18n/index, which this view's tests mock away.
const percentDigits = (value: number) => (Math.round(value * 100) / 100 === 100 ? 0 : 2)

const ArchiveProcessView = ({ election }: { election: LegacyElection }) => {
  const { t, i18n } = useTranslation()
  const percentage = (value: number) =>
    value.toLocaleString(i18n.language, {
      minimumFractionDigits: percentDigits(value),
      maximumFractionDigits: percentDigits(value),
    })
  const { format } = useDateFns()
  const localize = useLocalizedText()
  const { VOCDONI_ENVIRONMENT } = useAppEnv()
  const { clientEnv } = getVocdoniClientConfig(VOCDONI_ENVIRONMENT)
  // An environment with no explorer (TRY) gets no verification link.
  const explorerHref = explorerElectionUrl(clientEnv, election.id)

  const title = localize(election.title) || election.id
  const description = localize(election.description)

  return (
    <PageSection
      size='narrow'
      display='flex'
      flexDirection='column'
      alignItems='stretch'
      gap='6'
      px='4'
      py='8'
      w='full'
    >
      {election.header && <Image src={election.header} alt='' borderRadius='md' maxH='60' objectFit='cover' />}

      <Box>
        <HStack mb='2' gap='2' flexWrap='wrap'>
          <ElectionStatus status={election.status} />
          {election.secretUntilTheEnd && !election.resultsAvailable && (
            <Badge>{t('results_state.hidden_until_end', { defaultValue: 'Hidden until the end' })}</Badge>
          )}
        </HStack>
        <Heading as='h1' textStyle='display'>
          {title}
        </Heading>
        <Text color='fg.muted' textStyle='body-sm' mt='2'>
          {election.startDate &&
            `${t('process.date.starts', { defaultValue: 'Starts' })} ${format(election.startDate, t('organization.date_format'))}`}
          {election.startDate && election.endDate && ' · '}
          {election.endDate &&
            `${t('process.date.ends', { defaultValue: 'Ends' })} ${format(election.endDate, t('organization.date_format'))}`}
        </Text>
        <Text color='fg.muted' textStyle='body-sm'>
          {t('process.summary.votes_cast', {
            defaultValue: '{{votes}} votes cast',
            votes: election.voteCount,
            count: election.voteCount,
          })}
          {election.maxCensusSize > 0 && ' · '}
          {election.maxCensusSize > 0 && t('process.people_in_census', { count: election.maxCensusSize })}
        </Text>
      </Box>

      {description && <Editor defaultValue={description} disabled />}

      <VStack align='stretch' gap='4'>
        {election.questions.map((question, questionIndex) => (
          <Card.Root key={questionIndex} variant='outline'>
            <Card.Header>
              <SectionHeader title={localize(question.title)} description={localize(question.description)} />
            </Card.Header>
            <Card.Body>
              {!election.resultsAvailable ? (
                <Text color='fg.muted' textStyle='body-sm'>
                  {t('process_pdf.voting_process.results_hidden', {
                    defaultValue: 'Results are hidden until the process reaches the final results stage.',
                  })}
                </Text>
              ) : (
                <VStack align='stretch' gap='3'>
                  {question.choices.map((choice, choiceIndex) => (
                    <Box key={choiceIndex}>
                      <Flex justify='space-between' fontSize='sm' mb='1' gap='4'>
                        <Text>{localize(choice.title)}</Text>
                        <Text color='fg.muted' whiteSpace='nowrap'>
                          {choice.votes === null
                            ? t('public_process.no_tally', { defaultValue: 'No tally' })
                            : `${choice.votes} · ${choice.percentage === null ? '—' : `${percentage(choice.percentage)}%`}`}
                        </Text>
                      </Flex>
                      <Progress.Root value={choice.percentage ?? 0} variant='results'>
                        <Progress.Track>
                          <Progress.Range />
                        </Progress.Track>
                      </Progress.Root>
                    </Box>
                  ))}
                </VStack>
              )}
            </Card.Body>
          </Card.Root>
        ))}
      </VStack>

      {explorerHref && (
        <Box>
          <Text textStyle='body-sm' color='fg.muted' mb='1'>
            {t('public_process.verify', { defaultValue: 'Verify on the blockchain explorer:' })}
          </Text>
          <Link
            href={explorerHref}
            target='_blank'
            rel='noopener noreferrer'
            size='sm'
            display='inline-flex'
            alignItems='center'
            gap='1'
          >
            <ExternalLinkIcon />
            {t('public_process.verify_process', { defaultValue: 'View process' })}
          </Link>
        </Box>
      )}
    </PageSection>
  )
}

export default ArchiveProcessView
