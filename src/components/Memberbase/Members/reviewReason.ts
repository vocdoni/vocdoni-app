import { useTranslation } from 'react-i18next'
import type { ReviewQueueItem } from '~src/queries/member-imports'
import { memberAlias } from './memberAlias'

// The values a reason's sentence prints, taken from the first candidate and the row's member
export type ReviewReasonCase = {
  reason: ReviewQueueItem['reason']
  // The candidate's name, when the sentence names one
  name?: string
  // The candidate's member number, when it has one and the sentence names it
  number?: string
  // identifierConflict: the identifier the two sides disagree on
  identifier?: 'memberNumber' | 'nationalId'
  // multipleMatches: how many members of the list match, when that is two or more
  count?: number
}

// Both sides set and different. The backend matches these ignoring case, so the sentence does too.
const differs = (listed: string | undefined, filed: string | undefined) =>
  !!listed && !!filed && listed.trim().toLowerCase() !== filed.trim().toLowerCase()

// Which sentence a row's reason gets, and what it names. Pure, so it is tested without i18n.
export const reviewReasonCase = (item: ReviewQueueItem): ReviewReasonCase => {
  const { reason, member, candidates } = item
  if (reason === 'multipleMatches') {
    const count = item.candidateCount ?? candidates.length
    return count >= 2 ? { reason, count } : { reason }
  }
  const candidate = candidates[0]
  if (!candidate) return { reason }
  const name = memberAlias(candidate)
  switch (reason) {
    case 'nameMismatch':
    case 'nameMatch':
      return { reason, name, number: candidate.memberNumber || undefined }
    case 'identifierConflict':
      if (differs(candidate.memberNumber, member.memberNumber)) {
        return { reason, name, number: candidate.memberNumber, identifier: 'memberNumber' }
      }
      if (differs(candidate.nationalId, member.nationalId)) return { reason, name, identifier: 'nationalId' }
      return { reason }
    default:
      return { reason }
  }
}

// What the review queue asks about a row, in words: the reason the import kept it for a look.
export const useReviewReason = () => {
  const { t } = useTranslation()

  return (item: ReviewQueueItem): string => {
    const { reason, name, number, identifier, count } = reviewReasonCase(item)
    switch (reason) {
      case 'multipleMatches':
        return count
          ? t('members.review.reason.multiple_matches_count', {
              count,
              defaultValue: 'Matches {{count, number}} members of your list',
            })
          : t('members.review.reason.multiple_matches', {
              defaultValue: 'Matches more than one member of your list',
            })
      case 'nameMismatch':
        if (number) {
          return t('members.review.reason.name_mismatch_number', {
            number,
            defaultValue: 'Has the same email as member {{number}}',
          })
        }
        if (name) {
          return t('members.review.reason.name_mismatch_name', {
            name,
            defaultValue: 'Has the same email as {{name}}',
          })
        }
        return t('members.review.reason.name_mismatch', {
          defaultValue: 'Shares an email with a member of another name',
        })
      case 'nameMatch':
        if (name && number) {
          return t('members.review.reason.name_match_number', {
            name,
            number,
            defaultValue: 'You already have a {{name}}, member {{number}}',
          })
        }
        if (name) {
          return t('members.review.reason.name_match_name', {
            name,
            defaultValue: 'You already have a {{name}}',
          })
        }
        return t('members.review.reason.name_match', {
          defaultValue: 'Has the same name as a member of your list',
        })
      case 'identifierConflict':
        if (name && identifier === 'memberNumber') {
          return t('members.review.reason.identifier_conflict_number', {
            name,
            number,
            defaultValue: 'Matches {{name}}, who has member number {{number}}',
          })
        }
        if (name && identifier === 'nationalId') {
          return t('members.review.reason.identifier_conflict_national_id', {
            name,
            defaultValue: 'Matches {{name}}, who has another national ID',
          })
        }
        return t('members.review.reason.identifier_conflict', {
          defaultValue: 'Matches a member of your list, with another member number or national ID',
        })
      case 'duplicateInFile':
        return t('members.review.reason.duplicate_in_file', {
          defaultValue: 'Repeats another row of the file',
        })
      case 'censusConflict':
        return t('members.review.reason.census_conflict', {
          defaultValue: 'Would be a second voter of a census',
        })
    }
  }
}
