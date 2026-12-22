import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { useTranslation } from 'react-i18next'
import { abstentionsOf } from '~utils/question-tally'

/**
 * "12 eligible people identified themselves and did not answer it.", for a manager of the vote only (it tells who
 * identified and did not vote); null without one, or while the backend serves neither count.
 */
export const useAbstentionsLine = (question: VotingProcessQuestion, canManage: boolean): string | null => {
  const { t } = useTranslation()
  const count = abstentionsOf(question.results)
  if (!canManage || count === undefined) return null
  return count > 0
    ? t('votes.summary.abstentions', {
        defaultValue_one: '{{count, number}} eligible person identified themselves and did not answer it.',
        defaultValue_other: '{{count, number}} eligible people identified themselves and did not answer it.',
        count,
      })
    : t('votes.summary.abstentions_none', { defaultValue: 'Everyone eligible who identified themselves answered it.' })
}
