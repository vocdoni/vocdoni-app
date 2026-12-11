import { Card } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ReceiptCodes } from '~components/ui/ReceiptCodes'
import { useVoterFlow } from '../flow-context'
import { verifyUrlFor } from '../receipt'
import { NoticeCard } from './ScreenParts'

/**
 * A voted question's receipt (spec D1): its code, linked to where it is verified, or, with no code held, nothing but
 * the anonymous census's sentence that it cannot come back. Only for a vote the chain holds (`chain` `recorded`).
 */
export const QuestionVote = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  const { election, voteIds, anonymous, chain } = useVoterFlow()
  const question = election.questions[index]
  const code = voteIds[question.id]
  if (chain[index] !== 'recorded') return null
  if (!code) return anonymous ? <NoticeCard title={t('aside.anonymous_receipt_gone')} /> : null
  return (
    <Card.Root variant='ballot' mt='6' className='ph-no-capture'>
      <ReceiptCodes
        items={[
          {
            id: question.id,
            title: t('voter.receipt.card_title'),
            voteId: code,
            href: verifyUrlFor(election.chainId, code),
          },
        ]}
      />
    </Card.Root>
  )
}
