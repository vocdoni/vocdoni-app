import { Button, Checkbox, Field, Flex, Icon, Input, Popover, Text } from '@chakra-ui/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type AssignLabelsRequest,
  type MemberLabel,
  useAssignLabels,
  useCreateLabel,
  useLabels,
} from '~src/queries/labels'
import {
  type MemberFilter,
  RESOLVE_MAX_PAGES,
  RESOLVE_PAGE_SIZE,
  useMembersSummary,
  useReadMemberIds,
} from '~src/queries/members'
import { ChevronDownIcon, LabelIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { labelNameErrorMessage } from '../labelErrors'
import { labelNameError } from '../labelName'
import { useLabelWriteErrorToast } from '../useLabelWriteErrorToast'
import { useSingleFlight } from '../useSingleFlight'
import { type BulkSelection } from './useBulkSelection'
import { useLabelChangeToast } from './useLabelChangeToast'

type BulkLabelsContentProps = {
  selection: BulkSelection
  onDone: () => void
}

// Mounted only while the popover is open, so its queries run on demand.
const BulkLabelsContent = ({ selection, onDone }: BulkLabelsContentProps) => {
  const { t } = useTranslation()
  const baseId = useId()
  const { selectedRows } = useTable()
  const { data } = useLabels()
  const { data: summary } = useMembersSummary(selection.filter)
  const readIds = useReadMemberIds()
  const assign = useAssignLabels()
  const createLabel = useCreateLabel()
  const notifyChange = useLabelChangeToast()
  const showWriteError = useLabelWriteErrorToast()
  const flight = useSingleFlight()
  const changeFlight = useSingleFlight()
  const [changing, setChanging] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string>()
  const labels = data?.labels ?? []
  const atLimit = !!data && labels.length >= data.max
  // In "all matching" mode the counts come from the server, so they are undefined until it has sent them
  const total = selection.allMatching ? summary?.matching : selection.count

  // The members of the selection that carry the label, or undefined while the server has not counted them
  const carriers = (labelId: string): number | undefined =>
    selection.allMatching
      ? summary?.labels?.[labelId]
      : selectedRows.filter((row) => row.labels?.includes(labelId)).length

  // Undefined until the state is known: nothing is shown and nothing can change
  const stateOf = (labelId: string) => {
    const have = carriers(labelId)
    if (total === undefined || have === undefined) return undefined
    return { have, all: total > 0 && have === total, some: have > 0 && have < total }
  }

  // The members of the filter that this change flips: those without the label when adding, those with it when
  // removing. Undefined when they cannot be read whole, so the change goes ahead without an undo.
  const flippingIds = async (label: MemberLabel, adding: boolean) => {
    const have = carriers(label.id) ?? 0
    // The summary already tells the size: past the read's cap, the read would stop short, so it is not made
    if ((adding ? (total ?? 0) - have : have) > RESOLVE_PAGE_SIZE * RESOLVE_MAX_PAGES) return undefined
    const filter: MemberFilter = adding
      ? { ...selection.filter, notLabels: [...(selection.filter.notLabels ?? []), label.id] }
      : { ...selection.filter, labels: [...(selection.filter.labels ?? []), label.id] }
    try {
      const { ids, complete } = await readIds(filter)
      return complete ? ids : undefined
    } catch {
      return undefined
    }
  }

  // Adds the label to the selection, or removes it from the selection when every member has it
  const change = async (label: MemberLabel, adding: boolean) => {
    // One change at a time: its read and its write take a while, and a second click would repeat both
    if (!changeFlight.start()) return
    setChanging(true)
    const targets = selection.allMatching ? { filter: selection.filter } : { memberIds: selection.ids }
    const request: AssignLabelsRequest = { ...(adding ? { add: [label.id] } : { remove: [label.id] }), ...targets }
    try {
      // The members this change flips, read before the write so that its undo reverses exactly these. A selection
      // takes them from its rows' labels, which the table keeps current.
      const flipped = selection.allMatching
        ? await flippingIds(label, adding)
        : selectedRows.filter((row) => !!row.labels?.includes(label.id) !== adding).map((row) => row.id)
      const result = await assign.mutateAsync(request)
      const stat = result.labels.find((item) => item.id === label.id)
      const changed = (adding ? stat?.added : stat?.removed) ?? 0
      notifyChange({
        name: label.name,
        labelId: label.id,
        adding,
        changed,
        unchanged: result.matched - changed,
        memberIds: selection.allMatching ? undefined : selection.ids,
        // The undo is offered only when it reverses every member the server changed
        changedIds: flipped?.length === changed ? flipped : undefined,
      })
    } catch (error) {
      showWriteError(
        error,
        t('members.labels.bulk.assign_error', { defaultValue: 'Could not change the labels of the members' })
      )
    } finally {
      changeFlight.finish()
      setChanging(false)
    }
  }

  const toggle = (label: MemberLabel) => {
    const counted = stateOf(label.id)
    if (counted) change(label, !counted.all)
  }

  // One create at a time: a second Enter or click before the first lands would make the same label twice
  const create = async () => {
    const problem = labelNameError(name, labels)
    if (problem) {
      setNameError(labelNameErrorMessage(t, problem))
      return
    }
    if (!flight.start()) return
    try {
      const label = await createLabel.mutateAsync(name)
      setName('')
      setNameError(undefined)
      await change(label, true)
    } catch (error) {
      showWriteError(error, t('members.labels.create_error', { defaultValue: 'Could not create the label' }))
    } finally {
      flight.finish()
    }
  }

  return (
    <>
      <Popover.Header>
        <Popover.Title>
          {total === undefined
            ? t('members.labels.bulk.title_plain', { defaultValue: 'Labels of the selected members' })
            : t('members.labels.bulk.title', {
                defaultValue: 'Labels of the selected member',
                defaultValue_other: 'Labels of the {{count}} selected members',
                count: total,
              })}
        </Popover.Title>
      </Popover.Header>
      <Popover.Body>
        {labels.length === 0 && (
          <Text textStyle='caption' color='fg.subtle' px='2.5' pb='2'>
            {t('members.labels.bulk.empty', { defaultValue: 'You have no labels yet. Create one below.' })}
          </Text>
        )}
        {labels.map((label) => {
          const counted = stateOf(label.id)
          const stateId = `${baseId}-${label.id}`
          const state = !counted
            ? undefined
            : counted.all
              ? t('members.labels.bulk.state_all', { defaultValue: 'All have it' })
              : counted.some
                ? t('members.labels.bulk.state_some', {
                    defaultValue: '{{have}} of {{count}} have it',
                    have: counted.have,
                    count: total,
                  })
                : t('members.labels.bulk.state_none', { defaultValue: 'None has it' })
          return (
            <Checkbox.Root
              key={label.id}
              layout='row'
              checked={counted?.all ? true : counted?.some ? 'indeterminate' : false}
              disabled={assign.isPending || changing || !counted}
              onCheckedChange={() => toggle(label)}
            >
              <Checkbox.HiddenInput aria-describedby={state ? stateId : undefined} />
              <Checkbox.Control />
              <Checkbox.Label>{label.name}</Checkbox.Label>
              {state && (
                // The state is inside the label, so the whole row is one hit area; aria-hidden keeps it out of the name
                <Text id={stateId} as='span' aria-hidden textStyle='caption' color='fg.subtle'>
                  {state}
                </Text>
              )}
            </Checkbox.Root>
          )
        })}
      </Popover.Body>
      <Popover.Footer>
        <Text textStyle='caption' color='fg.subtle'>
          {t('members.labels.bulk.hint', {
            defaultValue: 'Tick a label to add it to every selected member. Untick it to remove it from all of them.',
          })}
        </Text>
      </Popover.Footer>
      <Popover.Footer>
        {atLimit ? (
          <Text textStyle='caption' color='fg.subtle'>
            {t('members.labels.limit_hint', {
              count: data?.max ?? 0,
              defaultValue_one: 'You already have {{count}} label, the maximum. To create another, delete it first.',
              defaultValue_other: 'You already have {{count}} labels, the maximum. To create one, delete one first.',
            })}
          </Text>
        ) : (
          <Field.Root invalid={!!nameError}>
            <Field.Label>{t('members.labels.bulk.create', { defaultValue: 'Create a label' })}</Field.Label>
            <Flex gap='1.5' w='full'>
              <Input
                size='compact'
                flex='1'
                minW='0'
                placeholder={t('members.labels.create_placeholder', { defaultValue: 'New label' })}
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setNameError(undefined)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    if (!changing) create()
                  }
                }}
              />
              <Button
                size='sm'
                variant='outline'
                disabled={createLabel.isPending || changing}
                onClick={() => create()}
              >
                {t('members.labels.bulk.create_and_add', { defaultValue: 'Create and add' })}
              </Button>
            </Flex>
            {total !== undefined && (
              <Field.HelperText>
                {t('members.labels.bulk.create_hint', {
                  count: total,
                  defaultValue_one: 'It is created and added to the selected member.',
                  defaultValue_other: 'It is created and added to the {{count}} selected members.',
                })}
              </Field.HelperText>
            )}
            {nameError && <Field.ErrorText>{nameError}</Field.ErrorText>}
          </Field.Root>
        )}
        <Button size='sm' variant='outline' alignSelf='flex-start' onClick={onDone}>
          {t('members.labels.bulk.done', { defaultValue: 'Done' })}
        </Button>
      </Popover.Footer>
    </>
  )
}

type BulkLabelsPopoverProps = {
  selection: BulkSelection
}

// Adds and removes labels on the selected members. Offered on the whole members list only.
export const BulkLabelsPopover = ({ selection }: BulkLabelsPopoverProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Named here, not by zag: it names the dialog only once its title is seen, which a lazily mounted one can miss
  const titleId = useId()

  return (
    <Popover.Root
      variant='panel'
      open={open}
      onOpenChange={({ open }) => setOpen(open)}
      ids={{ title: titleId }}
      lazyMount
      unmountOnExit
      positioning={{ placement: 'bottom-end' }}
    >
      <Popover.Trigger asChild>
        <Button size='sm' variant='outline'>
          <Icon as={LabelIcon} />
          {t('members.labels.bulk.open', { defaultValue: 'Labels' })}
          <Icon as={ChevronDownIcon} />
        </Button>
      </Popover.Trigger>
      <Popover.Positioner>
        {/* The counts are member data, so session replays must not record them */}
        <Popover.Content className='ph-no-capture' aria-labelledby={titleId}>
          <BulkLabelsContent selection={selection} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}
