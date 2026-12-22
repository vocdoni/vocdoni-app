import { Box, Card, Heading } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { QuestionResultBars } from '~components/Process/Dashboard/QuestionResultBars'
import { useVoterFlow } from '../flow-context'

/**
 * A question's result as a card: "Result" once the question is closed, "Provisional result" while it is not, with no
 * leader set apart until then. The bars are the organiser's; nothing names a winner.
 */
export const QuestionResultCard = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  const { election, facts } = useVoterFlow()
  const titleId = useId()
  const question = election.questions[index]
  const final = facts.room?.questions[index]?.state === 'closed'
  return (
    <Card.Root variant='ballot' mt='6'>
      <Box as='section' aria-labelledby={titleId} pt='4.5' px='5' pb='5'>
        <Heading as='h2' id={titleId} textStyle='ballot-result-title'>
          {final ? t('voter.room.result_title') : t('voter.room.result_provisional')}
        </Heading>
        <Box mt='3'>
          <QuestionResultBars
            question={question}
            results={question.results}
            final={final}
            weighted={election.census?.weighted === true}
            layout='plain'
          />
        </Box>
      </Box>
    </Card.Root>
  )
}
