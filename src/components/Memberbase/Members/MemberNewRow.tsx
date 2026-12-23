import { Box, Button, Card, Fieldset, Flex, Grid, IconButton, Separator, Table, Text } from '@chakra-ui/react'
import { type FormEvent, type KeyboardEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLabels } from '~src/queries/labels'
import { ChevronDownIcon } from '~theme/icons'
import { LabelPills } from '../LabelPills'
import { MemberFields } from './MemberFields'
import { COLUMN_COUNT, type OpenEdits, type OpenMember } from './MembersShared'
import { useMemberForm } from './useMemberForm'
import { useNewMemberChecks } from './useNewMemberChecks'

type MemberNewFormProps = {
  onClose: () => void
  // The row's Discard-or-Close button, focused when the row refuses to close over unsaved text
  actionRef?: RefObject<HTMLButtonElement | null>
  onEditsChange?: (edits: OpenEdits) => void
  narrowed?: boolean
}

// The form of a member that does not exist yet. It has no labels and no delete: both need the member's id.
export const MemberNewForm = ({ onClose, actionRef, onEditsChange, narrowed = false }: MemberNewFormProps) => {
  const { t } = useTranslation()
  // Which save button was pressed. A ref, as the save lands after the click and reads it then.
  const addAnother = useRef(false)
  const [addedAny, setAddedAny] = useState(false)
  // Kept across "Save and add another": the next member gets the same labels
  const [labelIds, setLabelIds] = useState<string[]>([])
  const { data: labelsData } = useLabels()
  const labels = labelsData?.labels ?? []
  // A label deleted since it was ticked, or kept by a draft, has no pill and the server refuses it: it is dropped.
  // Until the labels load, the ids are kept.
  const knownLabelIds = labelsData ? labelIds.filter((id) => labels.some((label) => label.id === id)) : labelIds
  useEffect(() => {
    if (knownLabelIds.length !== labelIds.length) setLabelIds(knownLabelIds)
  }, [knownLabelIds, labelIds])
  const formRef = useRef<HTMLDivElement>(null)
  const focusFirst = () => {
    formRef.current?.querySelector<HTMLInputElement>('input')?.focus()
  }
  const form = useMemberForm({
    restoreDraft: true,
    narrowed,
    labels: knownLabelIds,
    onDraftLabels: setLabelIds,
    onDone: () => {
      if (!addAnother.current) {
        onClose()
        return
      }
      // The form is empty again: the next member starts at its first field
      setAddedAny(true)
      focusFirst()
    },
  })
  const { methods, formId, isSubmitting, saving, submitOnce, hasChanges } = form
  const busy = isSubmitting || saving
  const checks = useNewMemberChecks(methods, form.isSaving)
  const toggleLabel = (labelId: string) =>
    setLabelIds((current) =>
      current.includes(labelId) ? current.filter((id) => id !== labelId) : [...current, labelId]
    )

  // The first input is the first column
  useEffect(() => {
    focusFirst()
  }, [])

  // Escape closes the form only when there is nothing to lose, and not while a save is in flight
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !hasChanges && !busy) onClose()
  }

  useEffect(() => {
    onEditsChange?.({ hasChanges, isSubmitting: busy })
    return () => onEditsChange?.({ hasChanges: false, isSubmitting: false })
  }, [hasChanges, busy])

  // Enter and a second click reach the form while a save is in flight: submitOnce refuses them
  const save = (another: boolean) =>
    submitOnce(() => {
      addAnother.current = another
    })

  return (
    <Box
      as='form'
      ref={formRef}
      id={formId}
      onKeyDown={onKeyDown}
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        save(false)
      }}
    >
      <Grid
        templateColumns={{ base: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }}
        columnGap='3'
        rowGap='3.5'
        p={{ base: '0', md: '4' }}
        pb='4'
      >
        <MemberFields form={form} foldExtra checks={checks} />
        <Fieldset.Root size='sm' gridColumn='1 / -1'>
          <Fieldset.Legend>
            {t('members.new.labels', { defaultValue: 'Labels' })}{' '}
            <Text as='span' textStyle='label-aside' color='fg.subtle'>
              {t('members.new.labels_optional', { defaultValue: '(optional)' })}
            </Text>
          </Fieldset.Legend>
          {labelsData && labels.length === 0 ? (
            <Fieldset.HelperText>
              {t('members.labels.detail.empty', {
                defaultValue: 'You have no labels yet. Create one under Labels in the members list.',
              })}
            </Fieldset.HelperText>
          ) : (
            <LabelPills labels={labels} selected={knownLabelIds} onToggle={toggleLabel} disabled={busy} />
          )}
        </Fieldset.Root>
      </Grid>
      <Separator />
      <Flex align='center' justify='flex-end' gap='2' flexWrap='wrap' px={{ base: '0', md: '4' }} py='2.5'>
        <Button ref={actionRef} variant='ghost' size='sm' onClick={onClose} disabled={busy}>
          {hasChanges
            ? t('members.detail.discard', { defaultValue: 'Discard changes' })
            : addedAny
              ? t('memberbase.add_member.done', { defaultValue: 'Done, close' })
              : t('members.detail.close', { defaultValue: 'Close' })}
        </Button>
        {/* A button, not a submit: Enter in a field must do what the primary button does */}
        <Button
          type='button'
          variant='outline'
          size='sm'
          loading={busy && addAnother.current}
          disabled={busy && !addAnother.current}
          onClick={() => save(true)}
        >
          {t('memberbase.add_member.save_and_add', { defaultValue: 'Save and add another' })}
        </Button>
        <Button type='submit' size='sm' loading={busy && !addAnother.current} disabled={busy && addAnother.current}>
          {checks.isAnotherMember
            ? t('members.new.save_another', { defaultValue: 'It’s another member: save' })
            : t('memberbase.add_member.save', { defaultValue: 'Save member' })}
        </Button>
      </Flex>
    </Box>
  )
}

// Closing hands focus back to the add button. The header's close keeps unsaved text, as a second click on an open
// member does: the row stays and its Discard changes button takes the focus.
const useNewRowClose = (openMember: OpenMember, addTrigger: RefObject<HTMLButtonElement | null>) => {
  const close = () => {
    openMember.closeOpen()
    addTrigger.current?.focus()
  }
  const tryClose = () => {
    if (openMember.hasChanges) openMember.openRow.actionRef.current?.focus()
    else close()
  }
  return { close, tryClose }
}

// Its two parts are direct children, so the card's header spaces them and the row's wrapper lays them out.
const NewMemberHeader = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation()

  return (
    <>
      <Text textStyle='body-strong'>{t('members.new.title', { defaultValue: 'New member' })}</Text>
      <IconButton
        variant='ghost'
        size='xs'
        aria-expanded
        aria-label={t('members.new.close', { defaultValue: 'Close the new member' })}
        onClick={onClose}
      >
        <ChevronDownIcon />
      </IconButton>
    </>
  )
}

type MemberNewRowProps = {
  openMember: OpenMember
  addTrigger: RefObject<HTMLButtonElement | null>
  narrowed: boolean
}

// The new member's row, at the top of the table: the edit row's form under a header line.
export const MemberNewRow = ({ openMember, addTrigger, narrowed }: MemberNewRowProps) => {
  const { close, tryClose } = useNewRowClose(openMember, addTrigger)

  return (
    <Table.Row data-current>
      <Table.Cell colSpan={COLUMN_COUNT} className='ph-no-capture'>
        <Flex align='center' justify='space-between' gap='2' px={{ base: '0', md: '4' }} pt='3'>
          <NewMemberHeader onClose={tryClose} />
        </Flex>
        <MemberNewForm
          onClose={close}
          actionRef={openMember.openRow.actionRef}
          onEditsChange={openMember.openRow.onEditsChange}
          narrowed={narrowed}
        />
      </Table.Cell>
    </Table.Row>
  )
}

// The new member's card, above the members' cards on a phone.
export const MemberNewCard = ({ openMember, addTrigger, narrowed }: MemberNewRowProps) => {
  const { close, tryClose } = useNewRowClose(openMember, addTrigger)

  return (
    <Card.Root variant='list-item' className='ph-no-capture'>
      <Card.Header>
        <NewMemberHeader onClose={tryClose} />
      </Card.Header>
      <MemberNewForm
        onClose={close}
        actionRef={openMember.openRow.actionRef}
        onEditsChange={openMember.openRow.onEditsChange}
        narrowed={narrowed}
      />
    </Card.Root>
  )
}
