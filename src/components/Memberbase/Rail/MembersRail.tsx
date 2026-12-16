import { useTranslation } from 'react-i18next'
import { FacetHint, FacetItem, FacetRail, FacetSection } from '~components/ui/FacetList'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { useAllGroups } from '~src/queries/groups'
import { useMembersCount } from '~src/queries/members'
import { useCensusParam } from '../Members/membersNavigation'

type MembersRailProps = {
  resetSearch: () => void
}

// The censuses of the organization beside the members list: all members, or one census's members.
export const MembersRail = ({ resetSearch }: MembersRailProps) => {
  const { t } = useTranslation()
  const { censusId, setCensus } = useCensusParam()
  // Unfiltered total: the rail counts the whole memberbase while the table is searched.
  const { total } = useMembersCount()
  const { data, isLoading, error } = useAllGroups()
  const censuses = data?.censuses ?? []
  const hasError = !!error && !isLoading

  const select = (id: string | null) => {
    setCensus(id)
    resetSearch()
  }

  return (
    <FacetRail aria-label={t('members.rail.label', { defaultValue: 'Censuses and filters' })}>
      <FacetSection>
        <FacetItem
          label={t('memberbase.members.title', { defaultValue: 'All members' })}
          count={total}
          selected={censusId === null}
          onSelect={() => select(null)}
        />
      </FacetSection>
      <FacetSection title={t('members.censuses.title', { defaultValue: 'Censuses' })}>
        {isLoading && <ListLoader />}
        <ListStateAlert
          show={hasError}
          title={t('members.censuses.load_error', { defaultValue: 'Could not load the censuses' })}
          error={error}
        />
        {!isLoading && !hasError && censuses.length === 0 && (
          <FacetHint>
            {t('members.censuses.empty', { defaultValue: 'You have no censuses yet. Select members to create one.' })}
          </FacetHint>
        )}
        {censuses.map((census) => (
          <FacetItem
            key={census.id}
            label={census.title}
            count={census.membersCount}
            selected={census.id === censusId}
            onSelect={() => select(census.id)}
          />
        ))}
      </FacetSection>
    </FacetRail>
  )
}
