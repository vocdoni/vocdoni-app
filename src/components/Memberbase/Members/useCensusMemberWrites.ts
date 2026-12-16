import { useTranslation } from 'react-i18next'
import { paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useToast } from '~components/Toast'
import { type Group, useUpdateGroup } from '~src/queries/groups'
import { censusWriteErrorMessage } from '../censusErrors'

// Adds members to a census or removes them, with the toast for each result. `onDone` runs once the write lands.
export const useCensusMemberWrites = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const updateGroup = useUpdateGroup()

  // A growth charge or a signed member can refuse the write; the toast says which.
  const showWriteError = (error: Error, title: string) => {
    const writeError = censusWriteErrorMessage(t, error)
    toast({
      title,
      description: writeError?.message,
      type: 'error',
      duration: 3000,
      isClosable: true,
      action: buyRoomAction(error),
      ...(writeError?.payment ? paymentErrorToastOptions : {}),
    })
  }

  const addMembers = (census: Group, memberIds: string[], onDone: () => void) => {
    updateGroup.mutate(
      { groupId: census.id, body: { addMembers: memberIds } },
      {
        onSuccess: () => {
          toast({
            title: t('members.censuses.added', {
              defaultValue: 'The selected members are now in "{{name}}".',
              name: census.title,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          onDone()
        },
        onError: (error: Error) =>
          showWriteError(error, t('members.censuses.add_error', { defaultValue: 'Could not add the members' })),
      }
    )
  }

  // No confirmation and no undo: the members can be added back to the census.
  const removeMembers = (census: Group, memberIds: string[], onDone: () => void) => {
    updateGroup.mutate(
      { groupId: census.id, body: { removeMembers: memberIds } },
      {
        onSuccess: () => {
          toast({
            title: t('members.censuses.removed', {
              defaultValue: '{{count}} member removed from "{{name}}".',
              defaultValue_other: '{{count}} members removed from "{{name}}".',
              count: memberIds.length,
              name: census.title,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          onDone()
        },
        onError: (error: Error) =>
          showWriteError(error, t('members.censuses.remove_error', { defaultValue: 'Could not remove the members' })),
      }
    )
  }

  return { isPending: updateGroup.isPending, addMembers, removeMembers }
}
