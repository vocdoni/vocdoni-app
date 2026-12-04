import { Box, Card } from '@chakra-ui/react'
import { useVoterFlow } from '../flow-context'
import { isRoomVisible } from '../voter-flow'
import { QuestionReadOnly } from './QuestionReadOnly'
import { ReceiptActions, receiptEntriesOf } from './ReceiptCard'

/**
 * The questions visible to this voter (spec D4), read-only, each with its vote and receipt (spec D1), or the one at
 * `index`. An anonymous census adds one copy and one download for every code held, as the platform cannot show them
 * again. `castOnly`: never every question, for the screens after the end (nothing open), which D2 does not change.
 */
export const VotedQuestions = ({ index, castOnly = false }: { index?: number; castOnly?: boolean }) => {
  const { election, facts, anonymous, voteIds } = useVoterFlow()
  const entries = anonymous ? receiptEntriesOf(election, voteIds) : []
  const shown =
    index !== undefined
      ? [index]
      : election.questions.flatMap((_question, at) => {
          const entry = facts.room?.questions[at]
          return !entry || isRoomVisible(entry, !castOnly && facts.showAll) ? [at] : []
        })
  return (
    <>
      {entries.length > 0 && (
        <Card.Root variant='ballot' mt='4' className='ph-no-capture'>
          <ReceiptActions entries={entries} />
        </Card.Root>
      )}
      {shown.map((at) => (
        <Box key={election.questions[at].id} mt='10'>
          <QuestionReadOnly index={at} />
        </Box>
      ))}
    </>
  )
}
