import { Switch } from '@chakra-ui/react'
import { Control, Controller, UseFormSetValue } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Process } from '../common'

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

  return (
    <Controller
      name={`questions.${index}.blankChoice`}
      control={control}
      render={({ field }) => (
        <Switch.Root
          id={`blank-choice-${index}`}
          checked={!!field.value}
          onCheckedChange={(details) => {
            field.onChange(details.checked)
            // Pin the title now, so a later language change does not rename the choice.
            setValue(
              `questions.${index}.blankChoiceTitle`,
              details.checked ? t('process_create.blank_choice.title', { defaultValue: 'Blank vote' }) : undefined
            )
          }}
        >
          <Switch.HiddenInput />
          <Switch.Label>
            {t('process_create.blank_choice.switch', { defaultValue: 'Add a blank vote option' })}
          </Switch.Label>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Root>
      )}
    />
  )
}
