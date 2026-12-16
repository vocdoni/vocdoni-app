import { Button } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UsersIcon } from '~theme/icons'
import { FacetCreate, FacetHint, FacetItem, FacetRail, FacetSection } from '~components/ui/FacetList'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { useToast } from '~components/Toast'
import { useAllGroups, useCreateGroup } from '~src/queries/groups'
import { useMembersCount } from '~src/queries/members'
import { useCensusParam } from '../Members/membersNavigation'
import { censusNameErrorMessage } from '../censusErrors'
import { censusNameError, normalizeCensusName } from '../censusName'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'
import { CensusEditList } from './CensusEditList'
import { LabelsSection } from './LabelsSection'
import { QuickListsSection } from './QuickListsSection'

// The censuses of the organization beside the members list: all members, or one census's members.
export const MembersRail = () => {
  const { t } = useTranslation()
  const { censusId, setCensus } = useCensusParam()
  // Unfiltered total: the rail counts the whole memberbase while the table is searched.
  const { total } = useMembersCount()
  const { data, isLoading, error } = useAllGroups()
  const censuses = data?.censuses ?? []
  const hasError = !!error && !isLoading
  const createGroup = useCreateGroup()
  const toast = useToast()
  const showWriteError = useCensusWriteErrorToast()
  const [editing, setEditing] = useState(false)
  // Edit mode ends with the last census: there is nothing left to edit.
  const editMode = editing && censuses.length > 0
  // A census created later must not open straight into edit mode.
  useEffect(() => {
    if (!isLoading && censuses.length === 0) setEditing(false)
  }, [isLoading, censuses.length])

  // A census starts with no members; the members are added from the list.
  const create = (name: string) => {
    const title = normalizeCensusName(name)
    return createGroup.mutateAsync({ title, memberIDs: [] }).then(
      (group) => {
        toast({
          title: t('members.censuses.created_empty', {
            defaultValue: 'You created the census "{{name}}". It has no members yet.',
            name: title,
          }),
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
        setCensus(group.id)
        return true
      },
      (error: Error) => {
        showWriteError(error, t('members.censuses.create_error', { defaultValue: 'Could not create the census' }))
        return false
      }
    )
  }

  const validate = (name: string) => {
    const problem = censusNameError(name, censuses)
    return problem ? censusNameErrorMessage(t, problem) : undefined
  }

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
      <FacetSection title={t('members.censuses.title', { defaultValue: 'Censuses' })}>
        {isLoading && <ListLoader />}
        <ListStateAlert
          show={hasError}
          title={t('members.censuses.load_error', { defaultValue: 'Could not load the censuses' })}
          error={error}
        />
        {!isLoading && !hasError && censuses.length === 0 && (
          <FacetHint>
            {t('members.censuses.empty', { defaultValue: 'You have no censuses yet. Create the first one below.' })}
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
        {!isLoading && !hasError && (
          <FacetCreate
            label={t('members.censuses.create_name', { defaultValue: 'New census name' })}
            placeholder={t('members.censuses.create_placeholder', { defaultValue: 'New census' })}
            submitLabel={t('members.censuses.create_submit', { defaultValue: 'Create' })}
            validate={validate}
            onCreate={create}
          />
        )}
        {censuses.length > 0 && (
          <Button variant='link' size='xs' alignSelf='flex-start' ms='2' onClick={() => setEditing(!editMode)}>
            {editMode
              ? t('members.censuses.edit_done', { defaultValue: 'Done, back to the list' })
              : t('members.censuses.edit', { defaultValue: 'Edit censuses' })}
          </Button>
        )}
      </FacetSection>
      <LabelsSection />
      <QuickListsSection />
    </FacetRail>
  )
}
