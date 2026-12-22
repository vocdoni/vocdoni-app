import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { type Group, useUpdateGroup } from '~src/queries/groups'
import { useInvalidateMembers } from '~src/queries/members'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'
import { useSingleFlight } from '../useSingleFlight'

// Adds members to a census or removes them, with the toast for each result. `onDone` runs once the write lands.
export const useCensusMemberWrites = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useCensusWriteErrorToast()
  const updateGroup = useUpdateGroup()
  const invalidateMembers = useInvalidateMembers()
  const flight = useSingleFlight()

  const write = (
    census: Group,
    body: { addMembers: string[] } | { removeMembers: string[] },
    { success, failure, onDone }: { success: string; failure: string; onDone: () => void }
  ) => {
    if (!flight.start()) return
    updateGroup.mutate(
      { groupId: census.id, body },
      {
        onSuccess: () => {
          flight.finish()
          // The census views read the members list, so its rows and counts refresh with the census.
          invalidateMembers()
          toast({ title: success, type: 'success', duration: 3000, isClosable: true })
          onDone()
        },
        onError: (error: Error) => {
          flight.finish()
          showWriteError(error, failure)
        },
      }
    )
  }

  const addMembers = (census: Group, memberIds: string[], onDone: () => void) =>
    write(
      census,
      { addMembers: memberIds },
      {
        success: t('members.censuses.added', {
          defaultValue: 'The selected members are now in "{{name}}".',
          name: census.title,
        }),
        failure: t('members.censuses.add_error', { defaultValue: 'Could not add the members' }),
        onDone,
      }
    )

  // No confirmation here: the caller asks first, since a vote that uses the census loses these members.
  const removeMembers = (census: Group, memberIds: string[], onDone: () => void) =>
    write(
      census,
      { removeMembers: memberIds },
      {
        success: t('members.censuses.removed', {
          defaultValue: '{{count}} member removed from "{{name}}".',
          defaultValue_other: '{{count}} members removed from "{{name}}".',
          count: memberIds.length,
          name: census.title,
        }),
        failure: t('members.censuses.remove_error', { defaultValue: 'Could not remove the members' }),
        onDone,
      }
    )

  return { isPending: updateGroup.isPending, addMembers, removeMembers }
}
