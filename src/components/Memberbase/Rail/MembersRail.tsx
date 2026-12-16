import { Button } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UsersIcon } from '~theme/icons'
import { FacetHint, FacetItem, FacetRail, FacetSection } from '~components/ui/FacetList'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { useAllGroups } from '~src/queries/groups'
import { useMembersCount } from '~src/queries/members'
import { useCensusParam } from '../Members/membersNavigation'
import { CensusEditList } from './CensusEditList'
import { LabelsSection } from './LabelsSection'

// The censuses of the organization beside the members list: all members, or one census's members.
export const MembersRail = () => {
  const { t } = useTranslation()
  const { censusId, setCensus } = useCensusParam()
  // Unfiltered total: the rail counts the whole memberbase while the table is searched.
  const { total } = useMembersCount()
  const { data, isLoading, error } = useAllGroups()
  const censuses = data?.censuses ?? []
  const hasError = !!error && !isLoading
  const [editing, setEditing] = useState(false)
  // Edit mode ends with the last census: there is nothing left to edit.
  const editMode = editing && censuses.length > 0
  // A census created later must not open straight into edit mode.
  useEffect(() => {
    if (!isLoading && censuses.length === 0) setEditing(false)
  }, [isLoading, censuses.length])

  return (
    <FacetRail aria-label={t('members.rail.label', { defaultValue: 'Censuses and filters' })}>
      <FacetSection>
        <FacetItem
          label={t('memberbase.members.title', { defaultValue: 'All members' })}
          icon={UsersIcon}
          count={total}
          selected={censusId === null}
          onSelect={() => setCensus(null)}
        />
      </FacetSection>
      <FacetSection
        title={t('members.censuses.title', { defaultValue: 'Censuses' })}
        action={
          censuses.length > 0 && (
            <Button variant='link' size='xs' onClick={() => setEditing(!editMode)}>
              {editMode
                ? t('members.censuses.edit_done', { defaultValue: 'Done, back to the list' })
                : t('members.censuses.edit', { defaultValue: 'Edit censuses' })}
            </Button>
          )
        }
      >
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
        {editMode ? (
          <CensusEditList censuses={censuses} />
        ) : (
          censuses.map((census) => (
            <FacetItem
              key={census.id}
              label={census.title}
              count={census.membersCount}
              selected={census.id === censusId}
              onSelect={() => setCensus(census.id)}
            />
          ))
        )}
      </FacetSection>
      <LabelsSection />
    </FacetRail>
  )
}
