import { Flex, IconButton } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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

// One member is open at a time: opening another closes the first, and a second click closes it.
export const useOpenMember = () => {
  const [openId, setOpenId] = useState<string | null>(null)
  const toggleOpen = (id: string) => setOpenId((current) => (current === id ? null : id))

  return { openId, toggleOpen }
}

type MemberExpandButtonProps = {
  member: Member
  open: boolean
  onToggle: () => void
}

// Shared by the table row and the phone card, so both name the member the same way.
export const MemberExpandButton = ({ member, open, onToggle }: MemberExpandButtonProps) => {
  const { t } = useTranslation()
  const name = memberAlias(member) || t('members.table.this_member', { defaultValue: 'this member' })

  return (
    <IconButton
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
