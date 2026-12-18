import { Card, Checkbox, Fieldset, Grid, Text, VisuallyHidden } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { labelNameErrorMessage } from '~components/Memberbase/labelErrors'
import type { MemberLabel } from '~src/queries/labels'
import type { ColumnValue } from './labelPlan'

export type ColumnLabelsPanelProps = {
  labels: MemberLabel[]
  max: number
  /** The most common values of the column, from columnLabelValues */
  values: ColumnValue[]
  /** The values ticked, as the file spells them */
  picked: string[]
  onChange: (picked: string[]) => void
}

// The values of a column that is set to "Labels": each ticked value becomes a label of its members.
export const ColumnLabelsPanel = ({ labels, max, values, picked, onChange }: ColumnLabelsPanelProps) => {
  const { t } = useTranslation()
  const baseId = useId()
  const free = Math.max(0, max - labels.length)

  const toggle = (value: string) => {
    onChange(picked.includes(value) ? picked.filter((item) => item !== value) : [...picked, value])
  }

  const note = ({ state, members, existing, error }: ColumnValue) => {
    const count = { count: members }
    if (state === 'existing') {
      return t('members.import.labels.value_existing', {
        ...count,
        name: existing,
        defaultValue_one: '1 member · you already have «{{name}}»',
        defaultValue_other: '{{count}} members · you already have «{{name}}»',
      })
    }
    if (state === 'new') {
      return t('members.import.labels.value_new', {
        ...count,
        defaultValue_one: '1 member · new label',
        defaultValue_other: '{{count}} members · new label',
      })
    }
    if (state === 'no_room') {
      return t('members.import.labels.value_no_room', {
        ...count,
        defaultValue_one: '1 member · no room',
        defaultValue_other: '{{count}} members · no room',
      })
    }
    const message = error ? labelNameErrorMessage(t, error) : ''
    return t('members.import.labels.value_invalid', {
      ...count,
      message,
      defaultValue_one: '1 member · {{message}}',
      defaultValue_other: '{{count}} members · {{message}}',
    })
  }

  return (
    <Card.Root variant='sunken' size='sm' gap='3'>
      <Text textStyle='body-sm' color='fg.muted'>
        {t('members.import.labels.column_intro', {
          defaultValue: 'Tick the values to turn them into labels. The values left unticked get no label.',
        })}
      </Text>
      <Fieldset.Root size='sm'>
        <VisuallyHidden>
          <Fieldset.Legend>
            {t('members.import.labels.column_values', { defaultValue: 'The values of this column' })}
          </Fieldset.Legend>
        </VisuallyHidden>
        <Grid templateColumns={{ base: '1fr', md: 'repeat(2, minmax(0, 1fr))' }} columnGap='4' rowGap='2'>
          {values.map((item, index) => {
            const noteId = `${baseId}-${index}`
            return (
              <Checkbox.Root
                key={item.value}
                layout='row'
                checked={picked.includes(item.value)}
                disabled={item.state === 'no_room' || item.state === 'invalid'}
                onCheckedChange={() => toggle(item.value)}
              >
                <Checkbox.HiddenInput aria-describedby={noteId} />
                <Checkbox.Control />
                <Checkbox.Label>
                  {item.value}
                  <Text id={noteId} as='span' display='block' textStyle='caption' color='fg.subtle'>
                    {note(item)}
                  </Text>
                </Checkbox.Label>
              </Checkbox.Root>
            )
          })}
        </Grid>
      </Fieldset.Root>
      <Text textStyle='caption' color='fg.subtle'>
        {t('members.import.labels.slots', {
          count: free,
          max,
          defaultValue_one: '1 of {{max}} labels free',
          defaultValue_other: '{{count}} of {{max}} labels free',
        })}
      </Text>
    </Card.Root>
  )
}
