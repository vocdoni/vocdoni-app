import { Flex, Icon, Input, InputGroup, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from '~theme/icons'
import { useOutletContext } from 'react-router'
import { CloseButton } from '~components/ui/CloseButton'
import { ResponsiveMenu } from '~components/ui/ResponsiveMenu'
import { useMembersCount } from '~src/queries/members'
import { MemberbaseTabsContext } from '..'

type MemberFiltersProps = {
  // Only the whole list offers deleting everything; a census has no such action.
  onDeleteAll?: () => void
  // The open row has unsaved edits, which a new search would drop: the search waits until they are saved or discarded
  searchLocked: boolean
}

export const MemberFilters = ({ onDeleteAll, searchLocked }: MemberFiltersProps) => {
  const { t } = useTranslation()
  const { search, setSearch, submitSearch } = useOutletContext<MemberbaseTabsContext>()
  const { total } = useMembersCount()

  const handleSearchChange = (e) => {
    setSearch(e.target.value)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    submitSearch()
  }

  return (
    // Its basis is the search's width, so the add menu wraps under it in a narrow header instead of squeezing it
    <Flex direction='column' gap='1' flexBasis='search' flexGrow='1' minW='0'>
      <Flex gap='2' align='center'>
        <InputGroup
          flexBasis='search'
          minW='0'
          as='form'
          onSubmit={handleSubmit}
          startElement={<Icon as={SearchIcon} />}
          endElement={
            search ? (
              <CloseButton
                size='xs'
                disabled={searchLocked}
                aria-label={t('members.table.clear_search', { defaultValue: 'Clear search' })}
                onClick={() => setSearch('')}
              />
            ) : undefined
          }
        >
          <Input
            disabled={searchLocked}
            aria-label={t('members.table.search_label', { defaultValue: 'Search members' })}
            placeholder={t('members.table.search', { defaultValue: 'Name, email, number, ID or birth date' })}
            value={search}
            onChange={handleSearchChange}
          />
        </InputGroup>
        {total >= 1 && onDeleteAll && (
          <ResponsiveMenu
            label={t('members.table.more_actions', { defaultValue: 'More actions' })}
            items={[
              {
                value: 'delete-all',
                label: t('members.table.delete_all', { defaultValue: 'Delete all members' }),
                danger: true,
                onSelect: onDeleteAll,
              },
            ]}
          />
        )}
      </Flex>
      {searchLocked && (
        <Text textStyle='body-sm' color='fg.subtle'>
          {t('members.table.search_locked', { defaultValue: 'Save or discard your changes to search' })}
        </Text>
      )}
    </Flex>
  )
}
