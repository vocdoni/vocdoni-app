import { Button } from '@chakra-ui/react'
import { EmptyState } from '~components/ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router'
import { MemberbaseTabsContext } from '..'
import { useTable } from '../TableProvider'

export const EmptyMembersMessage = () => {
  const { t } = useTranslation()
  const { error } = useTable()
  const { debouncedSearch, setSearch } = useOutletContext<MemberbaseTabsContext>()

  if (debouncedSearch) {
    return (
      <EmptyState
        size='sm'
        height='list.placeholder'
        title={t('members.empty.no_match_title', { defaultValue: 'No members match' })}
        description={
          error ? undefined : (
            // ph-no-capture: the search can be a member's name or email, which session replays must not record.
            <span className='ph-no-capture'>
              {t('members.empty.no_match_search', {
                defaultValue: 'No member has “{{search}}” in their name, surname, email or number.',
                search: debouncedSearch,
              })}
            </span>
          )
        }
      >
        <Button variant='outline' size='sm' onClick={() => setSearch('')}>
          {t('members.empty.clear_search', { defaultValue: 'Clear the search' })}
        </Button>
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
