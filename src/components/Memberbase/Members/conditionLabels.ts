import type { TFunction } from 'i18next'
import type { MemberCondition } from '~src/queries/members'

// The name of a member condition in the quick lists and the view title.
export const conditionLabel = (t: TFunction, condition: MemberCondition): string => {
  switch (condition) {
    case 'noEmail':
      return t('members.quick_lists.no_email', { defaultValue: 'No email' })
    case 'noPhone':
      return t('members.quick_lists.no_phone', { defaultValue: 'No mobile' })
    case 'noContact':
      return t('members.quick_lists.no_contact', { defaultValue: 'No email or mobile' })
    case 'invalidEmail':
      return t('members.quick_lists.invalid_email', { defaultValue: 'Incomplete email' })
    case 'minor':
      return t('members.quick_lists.under_18', { defaultValue: 'Under 18' })
    case 'under30':
      return t('members.quick_lists.under_30', { defaultValue: 'Under 30' })
  }
}
