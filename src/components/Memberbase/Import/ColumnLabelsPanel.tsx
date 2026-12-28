import { Card, Checkbox, Fieldset, Flex, Grid, Icon, Text, VisuallyHidden, chakra } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { labelNameErrorMessage } from '~components/Memberbase/labelErrors'
import { WarningIcon } from '~theme/icons'
import type { ColumnLabelValues, ColumnValue } from './labelPlan'

export type ColumnLabelsPanelProps = {
  max: number
  /** The most common values of the column, from columnLabelValues */
  column: ColumnLabelValues
  /** The values ticked, as the file spells them */
  picked: string[]
  onChange: (picked: string[]) => void
}

// The values of a column that is set to "Labels": each ticked value becomes a label of its members.
export const ColumnLabelsPanel = ({ max, column, picked, onChange }: ColumnLabelsPanelProps) => {
  const { t } = useTranslation()
  const baseId = useId()

  const toggle = (value: string) => {
    onChange(picked.includes(value) ? picked.filter((item) => item !== value) : [...picked, value])
  }

  const note = ({ state, members, existing, error }: ColumnValue) => {
    if (state === 'existing') {
      return t('members.import.labels.value_existing', {
        count: members,
        name: existing,
        defaultValue_one: '1 member · you already have “{{name}}”',
        defaultValue_other: '{{count}} members · you already have “{{name}}”',
      })
    }
    if (state === 'new') {
      return t('members.import.labels.value_new', {
        count: members,
        defaultValue_one: '1 member · new label',
        defaultValue_other: '{{count}} members · new label',
      })
    }
    if (state === 'no_room') {
      return t('members.import.labels.value_no_room', {
        count: members,
        defaultValue_one: '1 member · no room',
        defaultValue_other: '{{count}} members · no room',
      })
    }
    const message = error ? labelNameErrorMessage(t, error) : ''
    return t('members.import.labels.value_invalid', {
      count: members,
      message,
      defaultValue_one: '1 member · {{message}}',
      defaultValue_other: '{{count}} members · {{message}}',
    })
  }

  const full = column.remaining === 0 && column.values.some((value) => value.state === 'no_room')

  return (
    <Card.Root variant='sunken' size='sm' gap='3'>
      <Text textStyle='body-sm' color='fg.muted'>
        {column.remaining > 0
          ? t('members.import.labels.column_slots', {
              count: column.remaining,
              max,
              defaultValue_one: 'You can create 1 more label, up to {{max}} in all.',
              defaultValue_other: 'You can create {{count}} more labels, up to {{max}} in all.',
            })
          : t('members.import.labels.column_slots_none', {
              max,
              defaultValue: 'You have reached {{max}} labels, the most there can be.',
            })}
      </Text>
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
          {column.values.map((item, index) => {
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
                  <chakra.span className='ph-no-capture'>{item.value}</chakra.span>
                </Checkbox.Label>
                {/* Outside the label's name, read through aria-describedby */}
                <Text id={noteId} as='span' aria-hidden textStyle='caption' color='fg.subtle'>
                  {note(item)}
                </Text>
              </Checkbox.Root>
            )
          })}
        </Grid>
      </Fieldset.Root>
      {column.more > 0 && (
        <Text textStyle='caption' color='fg.subtle'>
          {t('members.import.labels.column_more', {
            count: column.more,
            defaultValue_one: 'And 1 more value, with few members. It gets no label.',
            defaultValue_other: 'And {{count}} more values, with few members. They get no label.',
          })}
        </Text>
      )}
      {full && (
        <Flex gap='1.5' align='flex-start'>
          <Icon as={WarningIcon} color='fg.warning' aria-hidden />
          <Text textStyle='body-sm' color='fg.warning'>
            {t('members.import.labels.column_full', {
              defaultValue:
                'There is no room for more new labels. You can still tick the values you already have as a label.',
            })}
          </Text>
        </Flex>
      )}
    </Card.Root>
  )
}
