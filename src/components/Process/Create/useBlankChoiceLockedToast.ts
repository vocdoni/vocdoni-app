import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'

// A fixed id: repeated changes update the one toast instead of stacking copies.
const BLANK_CHOICE_LOCKED_TOAST_ID = 'blank-choice-locked'

/** Tells the organizer that their change turned the blank vote option off on `count` questions. */
export const useBlankChoiceLockedToast = () => {
  const { t } = useTranslation()
  const toast = useToast()

  return (count: number) => {
    if (count < 1) return

    toast({
      id: BLANK_CHOICE_LOCKED_TOAST_ID,
      title: t('process_create.blank_choice.locked_notice', {
        defaultValue_one:
          'Blank votes were turned off on {{count}} multiple choice question because results are hidden.',
        defaultValue_other:
          'Blank votes were turned off on {{count}} multiple choice questions because results are hidden.',
        count,
      }),
      type: 'info',
      duration: 6000,
      closable: true,
    })
  }
}
