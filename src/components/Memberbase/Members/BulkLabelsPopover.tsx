import { Button, Checkbox, Field, Flex, Input, Popover, Stack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import {
  type AssignLabelsRequest,
  type MemberLabel,
  useAssignLabels,
  useCreateLabel,
  useLabels,
} from '~src/queries/labels'
import { useMembersSummary } from '~src/queries/members'
import { useTable } from '../TableProvider'
import { labelNameErrorMessage } from '../labelErrors'
import { labelNameError } from '../labelName'
import { useLabelWriteErrorToast } from '../useLabelWriteErrorToast'
import { type BulkSelection } from './useBulkSelection'
import { useLabelChangeToast } from './useLabelChangeToast'

type BulkLabelsContentProps = {
  selection: BulkSelection
  onDone: () => void
}

// Mounted only while the popover is open, so its queries run on demand.
const BulkLabelsContent = ({ selection, onDone }: BulkLabelsContentProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { selectedRows } = useTable()
  const { data } = useLabels()
  const { data: summary } = useMembersSummary(selection.filter)
  const assign = useAssignLabels()
  const createLabel = useCreateLabel()
  const notifyChange = useLabelChangeToast()
  const showCreateError = useLabelWriteErrorToast()
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string>()
  const labels = data?.labels ?? []
  const atLimit = !!data && labels.length >= data.max

  // Members of the selection that carry the label: counted from the rows, or from the server in "all matching" mode
  const carriers = (labelId: string) =>
    selection.allMatching
      ? (summary?.labels?.[labelId] ?? 0)
      : selectedRows.filter((row) => row.labels?.includes(labelId)).length

  // Adds the label to the selection, or removes it from the selection when every member has it
  const change = async (label: MemberLabel, adding: boolean) => {
    const targets = selection.allMatching ? { filter: selection.filter } : { memberIds: selection.ids }
    // The members that will change, from the rows on screen. Its undo reverses exactly these.
    const changedIds = selectedRows.filter((row) => !!row.labels?.includes(label.id) !== adding).map((row) => row.id)
    const request: AssignLabelsRequest = { ...(adding ? { add: [label.id] } : { remove: [label.id] }), ...targets }
    try {
      const result = await assign.mutateAsync(request)
      const stat = result.labels.find((item) => item.id === label.id)
      const changed = (adding ? stat?.added : stat?.removed) ?? 0
      notifyChange({
        name: label.name,
        adding,
        changed,
        unchanged: result.matched - changed,
        undo: selection.allMatching
          ? undefined
          : { ...(adding ? { remove: [label.id] } : { add: [label.id] }), memberIds: changedIds },
      })
    } catch (error) {
      toast({
        title: t('members.labels.bulk.assign_error', { defaultValue: 'Could not change the labels of the members' }),
        description: error.message,
        type: 'error',
        duration: 3000,
        isClosable: true,
      })
    }
  }

  const toggle = (label: MemberLabel) => {
    const have = carriers(label.id)
    change(label, !(selection.count > 0 && have === selection.count))
  }

  const create = async (andAdd: boolean) => {
    const problem = labelNameError(name, labels)
    if (problem) {
      setNameError(labelNameErrorMessage(t, problem))
      return
    }
    try {
      const label = await createLabel.mutateAsync(name)
      setName('')
      setNameError(undefined)
      if (andAdd) await change(label, true)
    } catch (error) {
      showCreateError(error, t('members.labels.create_error', { defaultValue: 'Could not create the label' }))
    }
  }

  return (
    <>
      <Popover.Header>
        {t('members.labels.bulk.title', {
          defaultValue: 'Labels of the selected member',
          defaultValue_other: 'Labels of the {{count}} selected members',
          count: selection.count,
        })}
      </Popover.Header>
      <Popover.Body>
        <Stack gap='3'>
          <Text textStyle='body-sm' color='fg.subtle'>
            {t('members.labels.bulk.hint', {
              defaultValue: 'Tick a label to add it to every selected member. Untick it to remove it from all of them.',
            })}
          </Text>
          {labels.length === 0 && (
            <Text textStyle='body-sm' color='fg.subtle'>
              {t('members.labels.bulk.empty', { defaultValue: 'You have no labels yet. Create one below.' })}
            </Text>
          )}
          {labels.map((label) => {
            const have = carriers(label.id)
            const all = selection.count > 0 && have === selection.count
            const state = all
              ? t('members.labels.bulk.state_all', { defaultValue: 'All have it' })
              : have > 0
                ? t('members.labels.bulk.state_some', {
                    defaultValue: '{{have}} of {{count}} have it',
                    have,
                    count: selection.count,
                  })
                : t('members.labels.bulk.state_none', { defaultValue: 'None has it' })
            return (
              <Flex key={label.id} align='center' justify='space-between' gap='3'>
                <Checkbox.Root
                  checked={all ? true : have > 0 ? 'indeterminate' : false}
                  disabled={assign.isPending}
                  onCheckedChange={() => toggle(label)}
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control />
                  <Checkbox.Label>{label.name}</Checkbox.Label>
                </Checkbox.Root>
                <Text textStyle='body-sm' color='fg.subtle'>
                  {state}
                </Text>
              </Flex>
            )
          })}
          {atLimit ? (
            <Text textStyle='body-sm' color='fg.subtle'>
              {t('members.labels.limit_hint', {
                count: data?.max ?? 0,
                defaultValue: 'You already have {{count}} labels, the maximum. To create one, delete one first.',
              })}
            </Text>
          ) : (
            <Field.Root invalid={!!nameError}>
              <Flex gap='2' wrap='wrap'>
                <Input
                  size='sm'
                  flex='1'
                  minW='0'
                  aria-label={t('members.labels.create_name', { defaultValue: 'New label name' })}
                  placeholder={t('members.labels.create_placeholder', { defaultValue: 'New label' })}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    setNameError(undefined)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      create(true)
                    }
                  }}
                />
                <Button size='sm' variant='outline' disabled={createLabel.isPending} onClick={() => create(false)}>
                  {t('members.labels.bulk.create', { defaultValue: 'Create a label' })}
                </Button>
                <Button size='sm' disabled={createLabel.isPending} onClick={() => create(true)}>
                  {t('members.labels.bulk.create_and_add', { defaultValue: 'Create and add' })}
                </Button>
              </Flex>
              {nameError && <Field.ErrorText>{nameError}</Field.ErrorText>}
            </Field.Root>
          )}
          <Flex justify='flex-end'>
            <Button size='sm' variant='outline' onClick={onDone}>
              {t('members.labels.bulk.done', { defaultValue: 'Done' })}
            </Button>
          </Flex>
        </Stack>
      </Popover.Body>
    </>
  )
}

type BulkLabelsPopoverProps = {
  selection: BulkSelection
}

// Adds and removes labels on the selected members. Offered on the whole members list only: a census has no labels.
export const BulkLabelsPopover = ({ selection }: BulkLabelsPopoverProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Popover.Root
      open={open}
      onOpenChange={({ open }) => setOpen(open)}
      lazyMount
      unmountOnExit
      positioning={{ placement: 'bottom-end' }}
    >
      <Popover.Trigger asChild>
        <Button size='sm' variant='outline'>
          {t('members.labels.bulk.open', { defaultValue: 'Labels' })}
        </Button>
      </Popover.Trigger>
      <Popover.Positioner>
        <Popover.Content>
          <BulkLabelsContent selection={selection} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}
