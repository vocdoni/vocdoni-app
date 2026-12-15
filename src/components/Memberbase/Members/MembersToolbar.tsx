import { Button, Flex, Icon, IconButton, Input, InputGroup } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { DeleteIcon, SearchIcon } from '~theme/icons'
import { useOutletContext } from 'react-router'
import { useMembersCount } from '~src/queries/members'
import { MemberbaseTabsContext } from '..'

type MemberFiltersProps = {
  onDelete: () => void
}

export const MemberFilters = ({ onDelete }: MemberFiltersProps) => {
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
    <Flex gap='2' flexDir={{ base: 'column', md: 'row' }}>
      <InputGroup
        maxW='[300px]'
        as='form'
        onSubmit={handleSubmit}
        endElement={
          <IconButton size='xs' variant='plain' aria-label='search' type='submit'>
            <Icon as={SearchIcon} />
          </IconButton>
        }
      >
        <Input
          placeholder={t('members.table.search', { defaultValue: 'Search members...' })}
          value={search}
          onChange={handleSearchChange}
        />
      </InputGroup>
      {total >= 1 && (
        <Button variant='danger' onClick={onDelete}>
          <Icon as={DeleteIcon} />
          {t('members.table.delete_all', {
            defaultValue: 'Delete (All)',
          })}
        </Button>
      )}
    </Flex>
  )
}
