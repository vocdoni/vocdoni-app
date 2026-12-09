import { Switch } from '@chakra-ui/react'
import { Control, Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Process } from '../common'

/** Adds a blank vote choice after the question's options. */
export const BlankChoiceSwitch = ({ index, control }: { index: number; control: Control<Process> }) => {
  const { t } = useTranslation()

  return (
    <Controller
      name={`questions.${index}.blankChoice`}
      control={control}
      render={({ field }) => (
        <Switch.Root
          id={`blank-choice-${index}`}
          checked={!!field.value}
          onCheckedChange={(details) => field.onChange(details.checked)}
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
