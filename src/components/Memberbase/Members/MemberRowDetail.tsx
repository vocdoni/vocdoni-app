import { Box, Button, Flex, Grid, Separator, Table } from '@chakra-ui/react'
import { type Ref, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Member } from '~src/queries/members'
import { DeleteMemberModal, DeleteModes } from './DeleteMembersDialog'
import { MemberFields } from './MemberFields'
import { MemberLabels } from './MemberLabels'
import { COLUMN_COUNT, type OpenEdits } from './MembersShared'
import { useMemberForm } from './useMemberForm'

type MemberDetailFormProps = {
  member: Member
  onClose: () => void
  onDeleted?: () => void
  // The list's Discard-or-Close button, focused when the list refuses to switch rows over these changes
  actionRef?: Ref<HTMLButtonElement>
  onEditsChange?: (edits: OpenEdits) => void
}

// The edit form of one member, opened under its table row or phone card.
export const MemberDetailForm = ({ member, onClose, onDeleted, actionRef, onEditsChange }: MemberDetailFormProps) => {
  const { t } = useTranslation()
  const [isDeleteOpen, setDeleteOpen] = useState(false)
  const form = useMemberForm({ member, onDone: onClose })
  const { methods, formId, onSubmit, isSubmitting, hasChanges } = form
  const formRef = useRef<HTMLDivElement>(null)

  // The first input is the first column. Not methods.setFocus: the form's reset on open drops the field refs it needs.
  useEffect(() => {
    formRef.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [])

  // Escape closes the form only when there is nothing to lose, and not while a save is in flight
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && !hasChanges && !isSubmitting) onClose()
  }

  useEffect(() => {
    onEditsChange?.({ hasChanges, isSubmitting })
    return () => onEditsChange?.({ hasChanges: false, isSubmitting: false })
  }, [hasChanges, isSubmitting])

  return (
    <>
      <Box as='form' ref={formRef} id={formId} onSubmit={methods.handleSubmit(onSubmit)} onKeyDown={onKeyDown}>
        <Grid
          templateColumns={{ base: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }}
          columnGap='3'
          rowGap='3.5'
          p={{ base: '0', md: '4' }}
          pb='4'
        >
          <MemberFields form={form} />
        </Grid>
        <Separator />
        <MemberLabels member={member} />
        <Separator />
        <Flex align='center' gap='2' px={{ base: '0', md: '4' }} py='2.5'>
          <Button variant='danger' size='sm' onClick={() => setDeleteOpen(true)}>
            {t('members.detail.delete', { defaultValue: 'Delete' })}
          </Button>
          <Box flex='1' />
          <Button ref={actionRef} variant='ghost' size='sm' onClick={onClose} disabled={isSubmitting}>
            {hasChanges
              ? t('members.detail.discard', { defaultValue: 'Discard changes' })
              : t('members.detail.close', { defaultValue: 'Close' })}
          </Button>
          <Button type='submit' size='sm' loading={isSubmitting} disabled={!hasChanges}>
            {t('memberbase.form.save', { defaultValue: 'Save changes' })}
          </Button>
        </Flex>
      </Box>
      {isDeleteOpen && (
        <DeleteMemberModal
          isOpen
          onClose={() => setDeleteOpen(false)}
          mode={DeleteModes.SELECTED}
          onDeleted={onDeleted ?? onClose}
          rows={[
            {
              id: member.id,
              name: member.name,
              surname: member.surname,
              email: member.email,
              memberNumber: member.memberNumber,
            },
          ]}
        />
      )}
    </>
  )
}

type MemberRowDetailProps = MemberDetailFormProps

// Sits right under the member's row, in normal flow so the rows around it stay in view.
export const MemberRowDetail = ({ member, onClose, onDeleted, actionRef, onEditsChange }: MemberRowDetailProps) => (
  <Table.Row data-current>
    <Table.Cell colSpan={COLUMN_COUNT} className='ph-no-capture'>
      <MemberDetailForm
        member={member}
        onClose={onClose}
        onDeleted={onDeleted}
        actionRef={actionRef}
        onEditsChange={onEditsChange}
      />
    </Table.Cell>
  </Table.Row>
)
