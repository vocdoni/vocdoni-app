import { Card, chakra, useSlotRecipe } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useProcessMetadataHistory } from '~queries/process-metadata'
import { SummaryCardHeader } from '../summary/SummaryCardHeader'

/** "Text changes": each published edit of the vote's texts, latest first; no card before the first one. */
export const BallotEditHistory = ({ processId }: { processId: string }) => {
  const { t } = useTranslation()
  const id = useId()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  const edit = useSlotRecipe({ key: 'ballotEdit' })()
  const { data: edits } = useProcessMetadataHistory(processId)
  if (!edits?.length) return null

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={id} data-testid='ballot-edit-history'>
      <SummaryCardHeader id={id} title={t('votes.ballot.history.title', { defaultValue: 'Text changes' })} />
      <ul>
        {[...edits].reverse().map(({ at, by, changes }) => (
          <chakra.li key={at} css={edit.row}>
            <chakra.span css={styles.statementTitle}>
              {t('votes.ballot.history.when', {
                defaultValue: '{{date, datetime}}',
                date: new Date(at),
                formatParams: { date: { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } },
              })}
            </chakra.span>
            <chakra.span css={styles.statementText} display='block'>
              {t('votes.ballot.history.entry', {
                defaultValue_one: '{{who}} · {{count}} text',
                defaultValue_other: '{{who}} · {{count}} texts',
                who: by.name || by.email || '',
                count: changes,
              })}
            </chakra.span>
          </chakra.li>
        ))}
      </ul>
      <chakra.p css={edit.empty}>
        {t('votes.ballot.history.report', { defaultValue: "They are listed in the vote's report." })}
      </chakra.p>
    </Card.Root>
  )
}
