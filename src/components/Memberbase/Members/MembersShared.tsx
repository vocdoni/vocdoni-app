import { Flex, IconButton } from '@chakra-ui/react'
import { type Ref, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Blocker, useBlocker } from 'react-router'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { InlineLoader } from '~components/ui/Loader'
import { ChevronDownIcon, ChevronRightIcon } from '~theme/icons'
import { type Member } from '~src/queries/members'
import { memberAlias } from './memberAlias'

export const MembersLoading = () => (
  <Flex justify='center' align='center' height='list.placeholder'>
    <InlineLoader color='fg.muted' />
  </Flex>
)

// Rows a fetch will replace stay in place but faded. Only placeholder rows (another page, sort or
// search) are `inert`: a same-key refetch can land while a row's card, rendered inside this container,
// is open. Select-all sits outside and is disabled instead.
export const placeholderRowsStyle = (isUpdatingRows: boolean, isPlaceholderData: boolean) => ({
  'aria-busy': isUpdatingRows || undefined,
  inert: isPlaceholderData || undefined,
  opacity: isUpdatingRows ? ('dimmed' as const) : ('[1]' as const),
  transition: '[opacity 0.15s ease-out]' as const,
})

export type OpenRow = {
  actionRef: RefObject<HTMLButtonElement | null>
  onChangesChange: (changed: boolean) => void
}

// One member is open at a time: opening another closes the first, and a second click closes it. While the open
// row has unsaved changes, opening or closing a row keeps it open and focuses its Discard changes button.
export const useOpenMember = (members: Member[]) => {
  const [openId, setOpenId] = useState<string | null>(null)
  const [hasChanges, setHasChanges] = useState(false)
  const actionRef = useRef<HTMLButtonElement>(null)
  // A page, sort or search change would unmount the open row and drop its edits, so it waits for a decision.
  const blocker = useBlocker(hasChanges)
  // A member that left the list (a new page, sort or search) closes, so it does not reopen when it comes back.
  useEffect(() => {
    if (openId && !members.some((member) => member.id === openId)) setOpenId(null)
  }, [members, openId])
  const toggleOpen = (id: string) => {
    if (hasChanges) {
      actionRef.current?.focus()
      return
    }
    setOpenId((current) => (current === id ? null : id))
  }
  // The row's own close (save, discard), which is allowed to drop the changes it has just dealt with
  const closeOpen = () => setOpenId(null)

  return { openId, toggleOpen, closeOpen, openRow: { actionRef, onChangesChange: setHasChanges }, blocker }
}

export type OpenMember = ReturnType<typeof useOpenMember>

type DiscardChangesDialogProps = {
  blocker: Blocker
  onDiscard: () => void
}

// Asks before a navigation drops the edits of the open row. Confirm drops them and goes on; closing keeps them.
export const DiscardChangesDialog = ({ blocker, onDiscard }: DiscardChangesDialogProps) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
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
