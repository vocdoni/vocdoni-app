import { Card, Checkbox, Field, Fieldset, Input, RadioGroup, Stack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { labelNameErrorMessage } from '~components/Memberbase/labelErrors'
import { LabelPills } from '~components/Memberbase/LabelPills'
import { Footnote } from '~components/ui/Footnote'
import { SectionHeader } from '~components/ui/SectionHeader'
import type { MemberLabel } from '~src/queries/labels'
import { type LabelChoice, type LabelPlan, type LabelRef, type LabelScope, labelChoiceError } from './labelPlan'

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
  const [nameBlurred, setNameBlurred] = useState(false)
  const nameError = labelChoiceError(choice, labels)
  // An empty name is only said to need one once the admin has left the field
  const shownError = nameError === 'required' && !nameBlurred ? null : nameError
  const newName = choice.newName ?? ''
  const total = plan.members.total
  const news = plan.members.new

  const nameOf = (ref: LabelRef) => ('id' in ref ? (labels.find((label) => label.id === ref.id)?.name ?? '') : ref.name)
  const join = (items: string[]) =>
    new Intl.ListFormat(i18n.resolvedLanguage, { style: 'long', type: 'conjunction' }).format(items)

  const toggleLabel = (labelId: string) => {
    const selected = choice.labelIds.includes(labelId)
    onChange({
      ...choice,
      labelIds: selected ? choice.labelIds.filter((id) => id !== labelId) : [...choice.labelIds, labelId],
    })
  }

  // One figure per label, or one when they all reach the same members; the rest is said when some already have it
  const counts = plan.chosenCounts.map((count) => ({ name: nameOf(count.label), members: count.members }))
  const sameCount = counts.every((count) => count.members === counts[0]?.members)
  let sentence = t('members.import.labels.summary_empty', {
    defaultValue: 'Pick a label, or type the name of the new one.',
  })
  if (counts.length > 0) {
    const parts = sameCount
      ? [
          t('members.import.labels.summary_same', {
            labels: join(counts.map((count) => `«${count.name}»`)),
            count: counts[0].members,
            defaultValue_one: '{{labels}} to 1 member',
            defaultValue_other: '{{labels}} to {{count}} members',
          }),
        ]
      : counts.map((count) =>
          t('members.import.labels.summary_each', {
            label: count.name,
            count: count.members,
            defaultValue_one: '«{{label}}» to 1 member',
            defaultValue_other: '«{{label}}» to {{count}} members',
          })
        )
    sentence = join(parts) + '.'
    if (plan.chosenCounts.some((count) => count.members < plan.reached)) {
      sentence +=
        ' ' +
        t('members.import.labels.summary_rest', {
          count: counts.length,
          defaultValue_one: 'The rest already have it.',
          defaultValue_other: 'The rest already have them.',
        })
    }
    if (plan.create.length > 0) {
      sentence +=
        ' ' +
        t('members.import.labels.summary_create', {
          count: plan.create.length,
          defaultValue_one: 'The new label is created when the import starts.',
          defaultValue_other: 'The new labels are created when the import starts.',
        })
    }
  }

  return (
    <Card.Root variant='section' size='sm' as='section' gap='4'>
      <SectionHeader
        title={t('members.import.labels.title', { defaultValue: 'Label the members of this file' })}
        description={t('members.import.labels.slots', {
          count: plan.free,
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
        <LabelPills labels={labels} selected={choice.labelIds} onToggle={toggleLabel}>
          {(plan.free > 0 || choice.newName !== null) && (
            <Checkbox.Root
              layout='pill'
              checked={choice.newName !== null}
              onCheckedChange={() => onChange({ ...choice, newName: choice.newName === null ? '' : null })}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
              <Checkbox.Label>{t('members.import.labels.new_one', { defaultValue: 'A new one' })}</Checkbox.Label>
            </Checkbox.Root>
          )}
        </LabelPills>
        {plan.free === 0 && choice.newName === null && (
          <Fieldset.HelperText>
            {t('members.import.labels.no_room_hint', {
              defaultValue: 'You have no free labels. Delete one under Labels to create another.',
            })}
          </Fieldset.HelperText>
        )}
      </Fieldset.Root>

      {choice.newName !== null && (
        <Field.Root invalid={!!shownError}>
          <Field.Label>{t('members.import.labels.name', { defaultValue: 'Name of the new label' })}</Field.Label>
          <Input
            size='sm'
            maxW='xs'
            value={newName}
            onChange={(event) => onChange({ ...choice, newName: event.target.value })}
            onBlur={() => setNameBlurred(true)}
          />
          {shownError && <Field.ErrorText>{labelNameErrorMessage(t, shownError)}</Field.ErrorText>}
        </Field.Root>
      )}
      {choice.newName !== null && plan.noRoom && (
        <Text role='alert' textStyle='body-sm' color='fg.error'>
          {t('members.import.labels.no_room', {
            defaultValue: 'There is no room for this label. Delete one under Labels first.',
          })}
        </Text>
      )}

      {(choice.labelIds.length > 0 || choice.newName !== null) && total > 0 && (
        <Fieldset.Root size='sm'>
          <Fieldset.Legend>{t('members.import.labels.who', { defaultValue: 'Who gets them' })}</Fieldset.Legend>
          <RadioGroup.Root
            value={plan.scope}
            onValueChange={({ value }) => onChange({ ...choice, scope: value === 'all' ? 'all' : 'new' })}
          >
            <Stack gap='2'>
              {news === total ? (
                <ScopeItem
                  value='new'
                  label={t('members.import.labels.scope_every', {
                    count: total,
                    defaultValue_one: 'The 1 member in the file is new',
                    defaultValue_other: 'All {{count}} members in the file are new',
                  })}
                />
              ) : news === 0 ? (
                <ScopeItem
                  value='all'
                  label={t('members.import.labels.scope_all', {
                    count: total,
                    defaultValue_one: 'Everyone in the file (1 member)',
                    defaultValue_other: 'Everyone in the file ({{count}} members)',
                  })}
                />
              ) : (
                <>
                  <ScopeItem
                    value='new'
                    label={t('members.import.labels.scope_new', {
                      count: news,
                      defaultValue_one: 'Only the 1 new member',
                      defaultValue_other: 'Only the {{count}} new members',
                    })}
                  />
                  <ScopeItem
                    value='all'
                    label={t('members.import.labels.scope_all', {
                      count: total,
                      defaultValue_one: 'Everyone in the file (1 member)',
                      defaultValue_other: 'Everyone in the file ({{count}} members)',
                    })}
                  />
                </>
              )}
            </Stack>
          </RadioGroup.Root>
        </Fieldset.Root>
      )}

      <Footnote pt='3' aria-live='polite'>
        {sentence}
      </Footnote>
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
