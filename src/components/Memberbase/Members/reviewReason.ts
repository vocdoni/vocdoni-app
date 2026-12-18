import { useTranslation } from 'react-i18next'
import type { MemberMatchReason } from '~src/queries/member-imports'

// What the review queue asks about a row, in words: the reason the import kept it for a look.
export const useReviewReason = () => {
  const { t } = useTranslation()

  return (reason: MemberMatchReason): string => {
    switch (reason) {
      case 'multipleMatches':
        return t('members.review.reason.multiple_matches', {
          defaultValue: 'Matches more than one member in your list',
        })
      case 'nameMismatch':
        return t('members.review.reason.name_mismatch', {
          defaultValue: 'Shares an email with a member of another name',
        })
      case 'nameMatch':
        return t('members.review.reason.name_match', {
          defaultValue: 'Has the same name as a member, and their phone or password cannot be compared',
        })
      case 'identifierConflict':
        return t('members.review.reason.identifier_conflict', {
          defaultValue: 'Has the same name, but another member number or national ID',
        })
      case 'duplicateInFile':
        return t('members.review.reason.duplicate_in_file', {
          defaultValue: 'Appears more than once in the file',
        })
      case 'censusConflict':
        return t('members.review.reason.census_conflict', {
          defaultValue: 'Would be a second voter of a census',
        })
    }
  }
}
