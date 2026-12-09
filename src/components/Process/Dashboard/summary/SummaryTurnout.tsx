import { Card, Grid, Span, Stack, Text } from '@chakra-ui/react'
import { useId } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { CensusRuler, type CensusRulerTone } from '~components/ui/CensusRuler'
import { quantity } from '~utils/numbers'
import { percentOf } from '~utils/vote-state'
import { SummaryCardHeader } from './SummaryCardHeader'
import type { SummaryModel } from './use-summary-model'

type SummaryTurnoutProps = {
  model: SummaryModel
  /**
   * Members who entered their credentials on the voting page and had them accepted (a failed attempt does not count),
   * voters included. The backend does not serve it yet: without it the card leaves out that bar and the abstention
   * that depends on it.
   */
  identified?: number
}

type Bar = { id: string; title: string; figure: number; note: string; tone: CensusRulerTone; closed?: boolean }

/**
 * "Who came in and who voted": the census, the members who identified and those who voted as three bars on the
 * census' scale, then the abstention among the identified and over the census. All at once only (question by
 * question the count is a floor, so no abstention follows from it), and only with a census size and a count.
 */
export const SummaryTurnout = ({ model, identified }: SummaryTurnoutProps) => {
  const { t } = useTranslation()
  const titleId = useId()
  const { state, byQuestion, count, countUnknown, total } = model
  if (state !== 'live' && state !== 'paused' && state !== 'closed') return null
  if (byQuestion || countUnknown || !total) return null

  const share = (part: number) =>
    t('votes.summary.turnout.share', { defaultValue: '{{percent}}% of the census', percent: percentOf(part, total) })
  // Whoever voted identified first: a count that lags behind the votes is raised to them.
  const entered = identified === undefined ? undefined : Math.max(identified, count)

  const bars: Bar[] = [
    {
      id: 'census',
      title: t('votes.summary.turnout.census', { defaultValue: 'In the census' }),
      figure: total,
      note: t('votes.summary.turnout.members', {
        defaultValue_one: 'member',
        defaultValue_other: 'members',
        count: total,
      }),
      tone: 'whole',
    },
    ...(entered === undefined
      ? []
      : [
          {
            id: 'identified',
            title: t('votes.summary.turnout.identified', { defaultValue: 'Identified' }),
            figure: entered,
            note: share(entered),
            tone: 'step' as const,
          },
        ]),
    {
      id: 'voted',
      title: t('votes.summary.turnout.voted', { defaultValue: 'Voted' }),
      figure: count,
      note: share(count),
      tone: 'count',
      closed: state === 'closed',
    },
  ]

  const b = <Span fontWeight='medium' color='fg' />
  // Set on each line: a Text does not inherit its size.
  const line = { base: 'body', lg: 'body-sm' } as const
  const idle = entered === undefined ? undefined : entered - count
  const idlePercent = idle === undefined ? undefined : percentOf(idle, entered)
  const absent = Math.max(total - count, 0)

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={titleId}>
      <SummaryCardHeader
        id={titleId}
        title={t('votes.summary.turnout.title', { defaultValue: 'Who came in and who voted' })}
      />
      <Card.Body>
        {/* One grid for the three rows, so the figures and their notes line up in columns. */}
        <Grid templateColumns='[minmax(0, 1fr) auto auto]' columnGap='3' rowGap='4'>
          {bars.map((bar) => (
            <Grid key={bar.id} gridColumn='[1 / -1]' templateColumns='subgrid' rowGap='2' alignItems='baseline'>
              <Text textStyle='bar-caption' minW='0'>
                {bar.title}
              </Text>
              <Text textStyle='figure' textAlign='end'>
                {quantity(bar.figure)}
              </Text>
              <Text textStyle='body-sm' color='fg.subtle' textAlign='end'>
                {bar.note}
              </Text>
              <CensusRuler
                gridColumn='[1 / -1]'
                layout='compact'
                value={bar.figure}
                max={total}
                tone={bar.tone}
                closed={bar.closed}
                label={t('votes.summary.turnout.bar_label', {
                  defaultValue: '{{title}}: {{figure}} ({{note}})',
                  title: bar.title,
                  figure: quantity(bar.figure),
                  note: bar.note,
                })}
              />
            </Grid>
          ))}
        </Grid>
      </Card.Body>
      <Card.Body>
        <Stack gap='1.5'>
          {idle !== undefined && idlePercent !== undefined && (
            <Text textStyle={line} color='fg.muted'>
              <Trans
                i18nKey='votes.summary.turnout.abstention_identified'
                defaults='<b>Abstention among those identified: {{abstained}}</b>, {{percent}}%. They identified and did not vote.'
                values={{ abstained: quantity(idle), percent: idlePercent }}
                components={{ b }}
              />
            </Text>
          )}
          <Text textStyle={line} color='fg.muted'>
            <Trans
              i18nKey='votes.summary.turnout.abstention_census'
              defaults='<b>Abstention over the census: {{abstained}}</b>, {{percent}}%.'
              values={{ abstained: quantity(absent), percent: percentOf(absent, total) }}
              components={{ b }}
            />
          </Text>
          {entered !== undefined && (
            <Text textStyle={line} color='fg.subtle'>
              {t('votes.summary.turnout.identified_note', {
                defaultValue:
                  'A member is identified when they enter the voting page with their credentials. It does not mean they are there now.',
              })}
            </Text>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  )
}
