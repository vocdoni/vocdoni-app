import { Box, Card, chakra, useSlotRecipe } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useProcessMetadataHistory } from '~queries/process-metadata'

/** "Text changes": each published edit of the vote's texts, latest first; nothing before the first one. */
export const BallotEditHistory = ({ processId }: { processId: string }) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  const { data: edits } = useProcessMetadataHistory(processId)
  if (!edits?.length) return null

  return (
    <Card.Body gap='2' py={{ base: '3.5', lg: '4' }} data-testid='ballot-edit-history'>
      <chakra.h3 css={styles.statementTitle}>
        {t('votes.ballot.history.title', { defaultValue: 'Text changes' })}
      </chakra.h3>
      <chakra.ul listStyleType='none' display='flex' flexDirection='column' gap='2'>
        {[...edits].reverse().map((edit) => (
          <Box as='li' key={edit.at}>
            <chakra.span css={styles.statementText} display='block'>
              {t('votes.ballot.history.when', {
                defaultValue: '{{date, datetime}}',
                date: new Date(edit.at),
                formatParams: { date: { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } },
              })}
            </chakra.span>
            <chakra.span css={styles.statementNote} display='block'>
              {t('votes.ballot.history.entry', {
                defaultValue_one: '{{who}} · {{count}} text',
                defaultValue_other: '{{who}} · {{count}} texts',
                who: edit.by.name || edit.by.email || '',
                count: edit.changes,
              })}
            </chakra.span>
          </Box>
        ))}
      </chakra.ul>
      <chakra.p css={styles.statementNote}>
        {t('votes.ballot.history.report', { defaultValue: "They are listed in the vote's report." })}
      </chakra.p>
    </Card.Body>
  )
}
