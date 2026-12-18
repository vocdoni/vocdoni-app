import { Card, Checkbox, Field, Fieldset, Flex, Input, RadioGroup, Stack, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { labelNameErrorMessage } from '~components/Memberbase/labelErrors'
import { labelNameError } from '~components/Memberbase/labelName'
import { LabelPills } from '~components/Memberbase/LabelPills'
import { Footnote } from '~components/ui/Footnote'
import { SectionHeader } from '~components/ui/SectionHeader'
import type { MemberLabel } from '~src/queries/labels'
import { type LabelChoice, type LabelPlan, type LabelScope } from './labelPlan'

export type LabelsBoxProps = {
  labels: MemberLabel[]
  max: number
  choice: LabelChoice
  onChange: (choice: LabelChoice) => void
  /** The plan of this choice, for the figures in the summary */
  plan: LabelPlan
}

// Labels the members of the file as they are imported. Labels are only added, never taken off a member.
export const LabelsBox = ({ labels, max, choice, onChange, plan }: LabelsBoxProps) => {
  const { t, i18n } = useTranslation()
  const free = plan.free
  const ticked = choice.labelIds.length > 0 || choice.newName !== null
  const newName = choice.newName ?? ''
  // Checked as the admin types, and once "A new one" is ticked, so an empty name says it needs one
  const nameError = choice.newName === null ? null : labelNameError(newName, labels)

  const nameOf = (id: string) => labels.find((label) => label.id === id)?.name ?? ''
  const labelNames = plan.chosen.map((ref) => ('id' in ref ? nameOf(ref.id) : ref.name)).filter((name) => name !== '')
  const names = new Intl.ListFormat(i18n.resolvedLanguage, { style: 'long', type: 'conjunction' }).format(
    labelNames.map((name) => `«${name}»`)
  )

  const toggleLabel = (labelId: string) => {
    const selected = choice.labelIds.includes(labelId)
    onChange({
      ...choice,
      labelIds: selected ? choice.labelIds.filter((id) => id !== labelId) : [...choice.labelIds, labelId],
    })
  }

  return (
    <Card.Root variant='section' size='sm' as='section' gap='4'>
      <SectionHeader
        title={t('members.import.labels.title', { defaultValue: 'Label the members of this file' })}
        description={t('members.import.labels.slots', {
          count: free,
          max,
          defaultValue_one: '1 of {{max}} labels free',
          defaultValue_other: '{{count}} of {{max}} labels free',
        })}
      />
      <Fieldset.Root size='sm'>
        <Fieldset.Legend>{t('members.import.labels.which', { defaultValue: 'Which labels' })}</Fieldset.Legend>
        {labels.length === 0 && (
          <Fieldset.HelperText>
            {t('members.import.labels.none', { defaultValue: 'You have no labels yet. Tick "A new one" to make one.' })}
          </Fieldset.HelperText>
        )}
        <LabelPills labels={labels} selected={choice.labelIds} onToggle={toggleLabel} />
        {(free > 0 || choice.newName !== null) && (
          <Flex flexWrap='wrap' gap='2'>
            <Checkbox.Root
              layout='pill'
              checked={choice.newName !== null}
              onCheckedChange={() => onChange({ ...choice, newName: choice.newName === null ? '' : null })}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
              <Checkbox.Label>{t('members.import.labels.new_one', { defaultValue: 'A new one' })}</Checkbox.Label>
            </Checkbox.Root>
          </Flex>
        )}
        {free === 0 && choice.newName === null && (
          <Fieldset.HelperText>
            {t('members.import.labels.no_room', {
              defaultValue: 'You have no free labels. Delete one under Labels to create another.',
            })}
          </Fieldset.HelperText>
        )}
      </Fieldset.Root>

      {choice.newName !== null && (
        <Field.Root invalid={!!nameError}>
          <Field.Label>{t('members.import.labels.name', { defaultValue: 'Name of the new label' })}</Field.Label>
          <Input
            size='sm'
            maxW='xs'
            value={newName}
            onChange={(event) => onChange({ ...choice, newName: event.target.value })}
          />
          {nameError && <Field.ErrorText>{labelNameErrorMessage(t, nameError)}</Field.ErrorText>}
        </Field.Root>
      )}
      {choice.newName !== null && plan.noRoom && (
        <Text role='alert' textStyle='body-sm' color='fg.error'>
          {t('members.import.labels.no_room_new', {
            defaultValue: 'There is no room for this label. Delete one under Labels first.',
          })}
        </Text>
      )}

      {ticked && (
        <Fieldset.Root size='sm'>
          <Fieldset.Legend>{t('members.import.labels.who', { defaultValue: 'Who gets them' })}</Fieldset.Legend>
          <RadioGroup.Root
            value={choice.scope}
            onValueChange={({ value }) => onChange({ ...choice, scope: value === 'all' ? 'all' : 'new' })}
          >
            <Stack gap='2'>
              <ScopeItem
                value='new'
                label={t('members.import.labels.scope_new', {
                  count: plan.members.new,
                  defaultValue_one: 'Only the 1 new member',
                  defaultValue_other: 'Only the {{count}} new members',
                })}
              />
              <ScopeItem
                value='all'
                label={t('members.import.labels.scope_all', {
                  count: plan.members.total,
                  defaultValue_one: 'Everyone in the file (1 member)',
                  defaultValue_other: 'Everyone in the file ({{count}} members)',
                })}
              />
            </Stack>
          </RadioGroup.Root>
        </Fieldset.Root>
      )}

      {ticked && labelNames.length > 0 && (
        <Footnote>
          <Text textStyle='body-sm' color='fg.subtle' aria-live='polite'>
            {choice.scope === 'all'
              ? t('members.import.labels.summary_all', {
                  labels: names,
                  count: plan.members.total,
                  defaultValue_one: '{{labels}} will be added to every member in the file (1 member).',
                  defaultValue_other: '{{labels}} will be added to every member in the file ({{count}} members).',
                })
              : t('members.import.labels.summary_new', {
                  labels: names,
                  count: plan.members.new,
                  defaultValue_one: '{{labels}} will be added to 1 new member.',
                  defaultValue_other: '{{labels}} will be added to {{count}} new members.',
                })}
            {plan.create.length > 0 &&
              ' ' +
                t('members.import.labels.summary_create', {
                  count: plan.create.length,
                  defaultValue_one: 'The new label is created when the import starts.',
                  defaultValue_other: 'The new labels are created when the import starts.',
                })}
          </Text>
        </Footnote>
      )}
      <Text textStyle='caption' color='fg.subtle'>
        {t('members.import.labels.only_added', {
          defaultValue: 'Labels are only added: nothing is taken off a member.',
        })}
      </Text>
    </Card.Root>
  )
}

type ScopeItemProps = {
  value: LabelScope
  label: string
}

const ScopeItem = ({ value, label }: ScopeItemProps) => (
  <RadioGroup.Item value={value}>
    <RadioGroup.ItemHiddenInput />
    <RadioGroup.ItemIndicator />
    <RadioGroup.ItemText>{label}</RadioGroup.ItemText>
  </RadioGroup.Item>
)
