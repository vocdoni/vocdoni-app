import { Button, Card, Flex, Grid, Stack, Stat, Text, useClipboard } from '@chakra-ui/react'
import { isBeforeStart } from '@vocdoni/api-client'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CensusRuler } from '~components/ui/CensusRuler'
import { quantity } from '~utils/numbers'
import { type Participation, sharesOf } from '~utils/participation'
import { isSettledQuestion } from '~utils/vote-state'
import { SummaryCardHeader } from './SummaryCardHeader'
import { useParticipationText } from './use-participation-text'
import type { SummaryModel } from './use-summary-model'

/** A text for the minutes of the assembly, to copy whole. */
const Minutes = ({ participation, model }: { participation: Participation; model: SummaryModel }) => {
  const { t } = useTranslation()
  const { lead, items } = useParticipationText().minutes(participation, model)
  const { copy, copied } = useClipboard({
    value: [lead, ...items.map((item, index) => `${index + 1}. ${item}`)].join('\n'),
  })

  return (
    <Card.Body pt='2.5' pb='4' gap='2.5'>
      <Flex align='center' justify='space-between' gap='3'>
        <Text fontWeight='medium-plus'>
          {t('votes.participation.minutes.title', { defaultValue: 'For the minutes' })}
        </Text>
        <Button variant='outline' size='sm' aria-live='polite' onClick={copy}>
          {copied
            ? t('votes.participation.minutes.copied', { defaultValue: 'Copied' })
            : t('votes.participation.minutes.copy', { defaultValue: 'Copy' })}
        </Button>
      </Flex>
      <Text textStyle='body-sm' color='fg.muted'>
        {lead}
      </Text>
      <Stack as='ol' gap='2'>
        {items.map((item, index) => (
          <Grid as='li' key={index} templateColumns='[{sizes.6} minmax(0, 1fr)]'>
            <Text textStyle='body-sm' color='fg.muted'>
              {index + 1}.
            </Text>
            <Text textStyle='body-sm' color='fg.muted'>
              {item}
            </Text>
          </Grid>
        ))}
      </Stack>
    </Card.Body>
  )
}

/**
 * Who took part, over the census, and who did not; once every question is over, with a text for the minutes. Left out
 * of a canceled vote, and of one with no full record of who identified.
 */
export const SummaryParticipation = ({ model }: { model: SummaryModel }) => {
  const { t } = useTranslation()
  const titleId = useId()
  const participationText = useParticipationText()
  const { election, state, participation, questionParticipation, questionStates, now } = model
  if (!participation || state === 'canceled') return null

  const { tookPart, census } = participation
  const past = state === 'closed'
  const absent = census - tookPart
  const { percent, rest } = sharesOf(tookPart, census)
  const share = (value: number) => t('votes.manage.percent', { defaultValue: '{{percent}}%', percent: value })
  // Final figures only: a question closed by the clock alone may still count votes.
  const withMinutes =
    past &&
    election.questions.every(
      (question, index) =>
        isSettledQuestion(question) &&
        (questionParticipation[index] !== undefined || ['notOpened', 'canceled'].includes(questionStates[index]))
    )

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={titleId}>
      <SummaryCardHeader id={titleId} title={t('votes.participation.title', { defaultValue: 'Turnout' })} />
      {tookPart ? (
        <>
          <Card.Body pt='3.5' pb='4' gap='2'>
            <Text textStyle='body-sm' fontWeight='medium'>
              {t('votes.participation.of_census', {
                defaultValue_one: 'Of the {{count, number}} member in the census',
                defaultValue_other: 'Of the {{count, number}} members in the census',
                count: census,
              })}
            </Text>
            <CensusRuler
              value={tookPart}
              max={census}
              closed={past}
              label={participationText.headline(participation, past)}
              layout='compact'
            />
            <Flex justify='space-between' gap='4'>
              <Stat.Root size='md' flex='initial'>
                <Stat.Label>
                  {past
                    ? t('votes.participation.took_part_past', {
                        defaultValue_one: 'Took part',
                        defaultValue_other: 'Took part',
                        count: tookPart,
                      })
                    : t('votes.participation.took_part_now', {
                        defaultValue_one: 'Has taken part',
                        defaultValue_other: 'Have taken part',
                        count: tookPart,
                      })}
                </Stat.Label>
                <Stat.ValueText>
                  {quantity(tookPart)}
                  <Stat.ValueUnit>{share(percent)}</Stat.ValueUnit>
                </Stat.ValueText>
              </Stat.Root>
              {absent > 0 && (
                <Stat.Root size='md' flex='initial' alignItems='flex-end'>
                  <Stat.Label>
                    {past
                      ? t('votes.participation.absent_past', {
                          defaultValue_one: 'Did not take part',
                          defaultValue_other: 'Did not take part',
                          count: absent,
                        })
                      : t('votes.participation.absent_now', {
                          defaultValue_one: 'Has not taken part yet',
                          defaultValue_other: 'Have not taken part yet',
                          count: absent,
                        })}
                  </Stat.Label>
                  <Stat.ValueText>
                    {quantity(absent)}
                    <Stat.ValueUnit>{share(rest)}</Stat.ValueUnit>
                  </Stat.ValueText>
                </Stat.Root>
              )}
            </Flex>
          </Card.Body>
          {withMinutes && <Minutes participation={participation} model={model} />}
        </>
      ) : (
        <Card.Body pt='3' pb='3.5'>
          <Text textStyle={{ base: 'body', lg: 'body-sm' }} color='fg.subtle'>
            {isBeforeStart(election.startDate, now)
              ? t('votes.participation.ready', {
                  defaultValue: 'Nobody has taken part yet. Members can come in when the vote starts.',
                })
              : participationText.headline(participation, past)}
          </Text>
        </Card.Body>
      )}
    </Card.Root>
  )
}
