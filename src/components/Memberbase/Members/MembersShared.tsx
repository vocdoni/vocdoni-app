import { Flex, IconButton } from '@chakra-ui/react'
import { type Ref, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Blocker, useBlocker } from 'react-router'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { InlineLoader } from '~components/ui/Loader'
import { ChevronDownIcon, ChevronRightIcon } from '~theme/icons'
import { type Member } from '~src/queries/members'
import { memberAlias } from './memberAlias'

// The checkbox, number, first and last name, email, labels and the expand button.
export const COLUMN_COUNT = 7

export const MembersLoading = () => (
  <Flex justify='center' align='center' height='list.placeholder'>
    <InlineLoader color='fg.muted' />
  </Flex>
)

// Rows a fetch will replace stay in place but faded (the theme's `data-fades-busy`). Only placeholder rows (another
// page, sort or search) are `inert`: a same-key refetch can land while a row's card, rendered inside this container,
// is open. Select-all sits outside and is disabled instead.
export const placeholderRowsStyle = (isUpdatingRows: boolean, isPlaceholderData: boolean) => ({
  'data-fades-busy': '',
  'aria-busy': isUpdatingRows || undefined,
  inert: isPlaceholderData || undefined,
})

// The open slot when it holds the new member's form instead of a member of the list
export const NEW_MEMBER = 'new'

export type OpenEdits = { hasChanges: boolean; isSubmitting: boolean }

const NO_EDITS: OpenEdits = { hasChanges: false, isSubmitting: false }

export type OpenRow = {
  actionRef: RefObject<HTMLButtonElement | null>
  listRef: RefObject<HTMLDivElement | null>
  onEditsChange: (edits: OpenEdits) => void
}

// One member is open at a time: opening another closes the first, and a second click closes it. While the open
// row has unsaved changes, opening or closing a row keeps it open and focuses its Discard changes button.
export const useOpenMember = (members: Member[]) => {
  const [openId, setOpenId] = useState<string | null>(null)
  const [edits, setEdits] = useState<OpenEdits>(NO_EDITS)
  const { hasChanges, isSubmitting } = edits
  const actionRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // A page or sort change would unmount the open row and drop its edits, so the router asks first. Search is not a
  // navigation: its input is disabled while the row has edits (see MemberFilters).
  // The buy action of a refused add leaves the page on purpose, with the member kept: that one move is let through
  const leavingOnPurpose = useRef(false)
  const blocker = useBlocker(() => {
    if (leavingOnPurpose.current) {
      leavingOnPurpose.current = false
      return false
    }
    return hasChanges
  })
  // A move the router is holding goes on once the open row has nothing to lose: saved, closed, or its member gone.
  useEffect(() => {
    if (blocker.state === 'blocked' && !hasChanges) blocker.proceed()
  }, [blocker, hasChanges])
  // A member that left the list (a new page, sort or search) closes, so it does not reopen when it comes back.
  useEffect(() => {
    if (openId && openId !== NEW_MEMBER && !members.some((member) => member.id === openId)) setOpenId(null)
  }, [members, openId])
  const toggleOpen = (id: string) => {
    if (hasChanges) {
      actionRef.current?.focus()
      return
    }
    setOpenId((current) => (current === id ? null : id))
  }
  // Same rule as opening a member: unsaved edits keep their row and get the focus
  const openNew = () => {
    if (hasChanges) {
      actionRef.current?.focus()
      return
    }
    setOpenId(NEW_MEMBER)
  }
  // The row's own close (save, discard), which is allowed to drop the changes it has just dealt with. The edits are
  // cleared here too, so a move blocked on them does not show the discard dialog for a row that is already gone.
  const closeOpen = () => {
    setOpenId(null)
    setEdits(NO_EDITS)
  }
  // The delete dialog's focus trap keeps focus until it unmounts with the row, so the list takes it on the next tick.
  // preventScroll keeps the page where the row was.
  const deleteOpen = () => {
    closeOpen()
    setTimeout(() => listRef.current?.focus({ preventScroll: true }))
  }
  // Called right before the row's buy action navigates: the guard lets that move through, with the edits kept.
  // The router reads the blocker as navigate starts, so the pass expires after this tick if nothing navigated.
  const allowNextLeave = () => {
    leavingOnPurpose.current = true
    setTimeout(() => {
      leavingOnPurpose.current = false
    }, 0)
  }

  return {
    openId,
    isNewOpen: openId === NEW_MEMBER,
    toggleOpen,
    openNew,
    closeOpen,
    deleteOpen,
    openRow: { actionRef, listRef, onEditsChange: setEdits },
    allowNextLeave,
    blocker,
    hasChanges,
    isSubmitting,
  }
}

export type OpenMember = ReturnType<typeof useOpenMember>

type DiscardChangesDialogProps = {
  blocker: Blocker
  hasChanges: boolean
  isSubmitting: boolean
  onDiscard: () => void
}

// Asks before a navigation drops the edits of the open row. Confirm drops them and goes on; closing keeps them.
// While the row saves, its edits are not discarded: the held move goes on when the save lands.
export const DiscardChangesDialog = ({ blocker, hasChanges, isSubmitting, onDiscard }: DiscardChangesDialogProps) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked' && hasChanges}
      confirmProps={{ disabled: isSubmitting }}
      onOpenChange={({ open }) => {
        if (!open && blocker.state === 'blocked') blocker.reset()
      }}
      title={t('members.detail.discard_title', { defaultValue: 'Discard your changes?' })}
      description={t('members.detail.discard_description', {
        defaultValue: "The changes to this member haven't been saved.",
      })}
      confirmText={t('members.detail.discard', { defaultValue: 'Discard changes' })}
      onConfirm={() => {
        onDiscard()
        if (blocker.state === 'blocked') blocker.proceed()
      }}
    />
  )
}

type MemberExpandButtonProps = {
  member: Member
  open: boolean
  onToggle: () => void
  ref?: Ref<HTMLButtonElement>
}

// Shared by the table row and the phone card, so both name the member the same way.
export const MemberExpandButton = ({ member, open, onToggle, ref }: MemberExpandButtonProps) => {
  const { t } = useTranslation()
  const name = memberAlias(member) || t('members.table.this_member', { defaultValue: 'this member' })

  return (
    <IconButton
      ref={ref}
      variant='ghost'
      size='xs'
      aria-expanded={open}
      aria-label={
        open
          ? t('members.table.close_card', { defaultValue: "Close {{name}}'s card", name })
          : t('members.table.open_card', { defaultValue: "Open {{name}}'s card", name })
      }
      onClick={onToggle}
    >
      {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
    </IconButton>
  )
}
