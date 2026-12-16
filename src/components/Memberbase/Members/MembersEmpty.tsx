import { Button } from '@chakra-ui/react'
import { EmptyState } from '~components/ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router'
import { MemberbaseTabsContext } from '..'
import { useTable } from '../TableProvider'
import { useMemberFilters } from './membersNavigation'

export const EmptyMembersMessage = () => {
  const { t } = useTranslation()
  const { error } = useTable()
  const { debouncedSearch, setSearch } = useOutletContext<MemberbaseTabsContext>()
  const { isFiltered, clear } = useMemberFilters()

  if (debouncedSearch || isFiltered) {
    const clearSearch = () => setSearch('')
    const clearAll = () => {
      clear()
      clearSearch()
    }
    return (
      <EmptyState
        size='sm'
        height='list.placeholder'
        title={t('members.empty.no_match_title', { defaultValue: 'No members match' })}
        description={
          error ? undefined : debouncedSearch ? (
            // ph-no-capture: the search can be a member's name or email, which session replays must not record.
            <span className='ph-no-capture'>
              {t('members.empty.no_match_search', {
                defaultValue: 'No member has “{{search}}” in their name, surname, email or number.',
                search: debouncedSearch,
              })}
            </span>
          ) : (
            t('members.empty.no_match_filters', { defaultValue: 'No member meets all the filters you have set.' })
          )
        }
      >
        {isFiltered ? (
          <Button variant='outline' size='sm' onClick={clearAll}>
            {t('members.empty.clear_filters', { defaultValue: 'Clear filters and search' })}
          </Button>
        ) : (
          <Button variant='outline' size='sm' onClick={clearSearch}>
            {t('members.empty.clear_search', { defaultValue: 'Clear the search' })}
          </Button>
        )}
      </EmptyState>
    )
  }

  return (
    <EmptyState
      size='sm'
      height='list.placeholder'
      title={error ? error.message.toString() : t('members.table.no_results', { defaultValue: 'No members found' })}
      description={
        error
          ? undefined
          : t('members.list.empty_description', { defaultValue: 'Add your first member to get started.' })
      }
    />
  )
}
