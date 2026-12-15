import { EmptyState } from '~components/ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router'
import { MemberbaseTabsContext } from '..'
import { useTable } from '../TableProvider'

export const EmptyMembersMessage = () => {
  const { t } = useTranslation()
  const { error } = useTable()
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()

  return (
    <EmptyState
      size='sm'
      height='[150px]'
      title={
        debouncedSearch
          ? t('members.table.no_filter_results', {
              defaultValue: 'No members matching these attributes',
            })
          : error
            ? error.message.toString()
            : t('members.table.no_results', {
                defaultValue: 'No members found',
              })
      }
      description={
        error
          ? undefined
          : debouncedSearch
            ? t('members.list.no_search_results_description', { defaultValue: 'Try adjusting your search terms.' })
            : t('members.list.empty_description', { defaultValue: 'Add your first member to get started.' })
      }
    />
  )
}
