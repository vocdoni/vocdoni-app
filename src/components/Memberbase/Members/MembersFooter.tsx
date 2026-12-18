import { Text } from '@chakra-ui/react'
import { useRoutedPagination } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router'
import { MEMBERS_PAGE_SIZE, useUrlPagination } from '~src/queries/members'
import { MemberbaseTabsContext } from '..'
import { useTable } from '../TableProvider'
import { useCensusParam } from './membersNavigation'

// Range of rows on screen. Its total follows the active search, so the copy switches to
// "results" while searching; the whole memberbase size sits on the rail's All members row.
export const MembersRangeSummary = () => {
  const { t } = useTranslation()
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()
  const { page, pagination } = useRoutedPagination()
  const { limit: urlLimit } = useUrlPagination(MEMBERS_PAGE_SIZE)
  const { censusId } = useCensusParam()
  // A census pages by MEMBERS_PAGE_SIZE whatever the URL says (see useCensusParam)
  const limit = censusId ? MEMBERS_PAGE_SIZE : urlLimit
  const { data, isPlaceholderData } = useTable()
  const count = pagination?.totalItems

  // Placeholder rows belong to the previous page or sort, so the range would be wrong until the new rows arrive.
  if (isPlaceholderData || !count || !data.length) return null

  const from = (page - 1) * limit + 1
  const to = from + data.length - 1

  return (
    <Text textStyle='body-sm'>
      {debouncedSearch
        ? t('members.table.showing_results', {
            defaultValue: 'Showing {{from, number}}–{{to, number}} of {{count, number}} result',
            defaultValue_other: 'Showing {{from, number}}–{{to, number}} of {{count, number}} results',
            count,
            from,
            to,
          })
        : t('members.table.showing_members', {
            defaultValue: 'Showing {{from, number}}–{{to, number}} of {{count, number}} member',
            defaultValue_other: 'Showing {{from, number}}–{{to, number}} of {{count, number}} members',
            count,
            from,
            to,
          })}
    </Text>
  )
}
