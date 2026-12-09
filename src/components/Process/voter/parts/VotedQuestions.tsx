import { Box, Card } from '@chakra-ui/react'
import { useVoterFlow } from '../flow-context'
import { isRoomEligible, isRoomVisible } from '../voter-flow'
import { QuestionReadOnly } from './QuestionReadOnly'
import { ReceiptActions, receiptEntriesOf } from './ReceiptCard'

/**
 * The questions this voter may vote, or the ones they cast when there is no room, read-only, each with its vote and
 * receipt, or the one at `index`. An anonymous census adds a copy and a download for every code.
 */
export const VotedQuestions = ({
  index,
  castOnly = false,
}: {
  index?: number
  /** Only the open or cast questions: the screens after the end, which list what the voter took part in. */
  castOnly?: boolean
}) => {
  const { election, facts, anonymous, voteIds, chain, statuses } = useVoterFlow()
  const entries = anonymous ? receiptEntriesOf(election, voteIds) : []
  const shown =
    index !== undefined
      ? [index]
      : election.questions.flatMap((_question, at) => {
          const entry = facts.room?.questions[at]
          // No room: a signed or `unconfirmed` vote stays listed, though the chain record reads it as missing.
          const cast = chain[at] !== 'missing' || statuses[at] === 'signed' || statuses[at] === 'unconfirmed'
          if (!entry) return cast ? [at] : []
          return (castOnly ? isRoomVisible(entry) : isRoomEligible(entry)) ? [at] : []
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
