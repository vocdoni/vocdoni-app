import { RoutedPaginationProvider } from '@vocdoni/react-components'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { generatePath, useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { MemberbaseTabsContext } from '~components/Memberbase'
import MembersTable from '~components/Memberbase/Members'
import { ReviewQueue } from '~components/Memberbase/Members/ReviewQueue'
import {
  useCensusParam,
  useImportId,
  useMemberFilters,
  useReviewView,
} from '~components/Memberbase/Members/membersNavigation'
import { TableProvider } from '~components/Memberbase/TableProvider'
import { Routes } from '~routes'
import { useAllGroups } from '~src/queries/groups'
import { useLabels } from '~src/queries/labels'
import { usePaginatedMembers } from '~src/queries/members'

const useMemberColumns = () => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      {
        label: t('members.fields.firstname', { defaultValue: 'First name' }),
        id: 'name',
      },
      {
        label: t('members.fields.surname', { defaultValue: 'Last name' }),
        id: 'surname',
      },
      {
        label: t('members.fields.email', { defaultValue: 'Email' }),
        is2fa: true,
        id: 'email',
      },
      {
        label: t('members.fields.phone', { defaultValue: 'Phone' }),
        is2fa: true,
        id: 'phone',
      },
      {
        label: t('members.fields.member_number', { defaultValue: 'Member number' }),
        id: 'memberNumber',
      },
      {
        label: t('members.fields.national_id', { defaultValue: 'National ID' }),
        id: 'nationalId',
      },
      {
        label: t('members.fields.birth_date', { defaultValue: 'Birth date' }),
        id: 'birthDate',
      },
      {
        label: t('members.fields.weight', { defaultValue: 'Voting power (Weight)' }),
        id: 'weight',
      },
      {
        label: t('members.fields.password', { defaultValue: 'Password' }),
        id: 'password',
      },
    ],
    [t]
  )
}

// A label that no longer exists is dropped from the URL, replacing the entry: the backend answers an unknown label id
// with 400.
const usePruneStaleLabels = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { labels } = useMemberFilters()
  const { data: labelsData, isFetching: labelsFetching } = useLabels()
  const labelsParam = searchParams.get('labels')

  // Only a settled list counts: a label created just now is missing from the cache until its refetch lands.
  useEffect(() => {
    if (!labelsData || labelsFetching) return
    const known = new Set(labelsData.labels.map((label) => label.id))
    const kept = labels.filter((id) => known.has(id))
    if (kept.length === labels.length) return
    const params = new URLSearchParams(searchParams)
    if (kept.length) params.set('labels', kept.join(','))
    else params.delete('labels')
    const query = params.toString()
    navigate(`${generatePath(Routes.dashboard.memberbase.members, { page: '1' })}${query ? `?${query}` : ''}`, {
      replace: true,
    })
  }, [labelsData, labelsFetching, labelsParam])
}

const Members = () => {
  const { t } = useTranslation()
  const columns = useMemberColumns()
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()
  const { censusId, setCensus } = useCensusParam()
  const { data: groups, isSuccess: groupsLoaded, isFetching: groupsFetching } = useAllGroups()
  const { labels, conditions } = useMemberFilters()
  const importId = useImportId()
  const isReview = useReviewView()
  usePruneStaleLabels()
  const { data, isLoading, isFetching, isPlaceholderData, error } = usePaginatedMembers({
    search: debouncedSearch,
    filter: { labels, conditions, groupId: censusId ?? undefined, importId: importId ?? undefined },
    // The review queue is listed instead of the members
    enabled: !isReview,
  })
  // A census that is gone (deleted, or never this organization's) shows all members instead. Only a settled list
  // counts: a census just created is missing from the list until its refetch lands.
  const isUnknownCensus =
    !!censusId && groupsLoaded && !groupsFetching && !groups?.censuses.some((census) => census.id === censusId)

  useEffect(() => {
    if (isUnknownCensus) setCensus(null, { replace: true })
  }, [isUnknownCensus])

  const members = data?.members || []
  const pagination = data?.pagination || {
    totalItems: 0,
    currentPage: 0,
    lastPage: 0,
    previousPage: null,
    nextPage: null,
  }
  // An empty list is the table's own empty state; only a failure gets an alert.
  const hasError = !!error && !(isLoading || isFetching)

  return (
    <TableProvider
      data={members}
      initialColumns={columns}
      loading={isLoading}
      isFetching={isFetching}
      isPlaceholderData={isPlaceholderData}
      error={error}
    >
      <RoutedPaginationProvider path={Routes.dashboard.memberbase.members} pagination={pagination}>
        <ListStateAlert
          show={hasError}
          title={t('members.list.error', { defaultValue: 'Unable to load members' })}
          error={error}
        />
        {isReview ? <ReviewQueue /> : <MembersTable />}
      </RoutedPaginationProvider>
    </TableProvider>
  )
}

export default Members
