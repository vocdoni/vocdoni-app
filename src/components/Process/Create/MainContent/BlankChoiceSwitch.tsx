import { Switch, Text } from '@chakra-ui/react'
import { useId } from 'react'
import { Control, Controller, UseFormSetValue, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { blankChoiceLocked, Process } from '../common'

/** Adds a blank vote choice after the question's options. */
export const BlankChoiceSwitch = ({
  index,
  control,
  setValue,
}: {
  index: number
  control: Control<Process>
  setValue: UseFormSetValue<Process>
}) => {
  const { t } = useTranslation()
  const helpId = useId()
  const [resultVisibility, questionType] = useWatch({
    control,
    name: ['resultVisibility', `questions.${index}.type`],
  })
  const locked = blankChoiceLocked(resultVisibility, questionType)

  return (
    <Controller
      name={`questions.${index}.blankChoice`}
      control={control}
      render={({ field }) => (
        <>
          <Switch.Root
            id={`blank-choice-${index}`}
            checked={!locked && !!field.value}
            disabled={locked}
            onCheckedChange={(details) => {
              field.onChange(details.checked)
              // Pin the title now, so a later language change does not rename the choice.
              setValue(
                `questions.${index}.blankChoiceTitle`,
                details.checked ? t('process_create.blank_choice.title', { defaultValue: 'Blank vote' }) : undefined
              )
            }}
          >
            <Switch.HiddenInput aria-describedby={locked ? helpId : undefined} />
            <Switch.Label>
              {t('process_create.blank_choice.switch', { defaultValue: 'Add a blank vote option' })}
            </Switch.Label>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Root>
          {locked && (
            <Text id={helpId} textStyle='caption' color='fg.muted' mt='1'>
              {t('process_create.blank_choice.locked', {
                defaultValue: 'Blank votes are not available on multiple choice questions while results are hidden.',
              })}
            </Text>
          )}
        </>
      )}
    />
  )
}
