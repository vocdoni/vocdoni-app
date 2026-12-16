import { Button, Field, Flex, Input } from '@chakra-ui/react'
import { type KeyboardEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { FacetEditBox, FacetEditRow } from '~components/ui/FacetList'
import { type Group, useDeleteGroup, useDuplicateGroup, useUpdateGroup } from '~src/queries/groups'
import { CopyIcon, DeleteIcon, EditIcon } from '~theme/icons'
import { useCensusParam } from '../Members/membersNavigation'
import { censusWriteErrorMessage } from '../censusErrors'
import { type CensusNameError, censusNameError, nextDuplicateName, normalizeCensusName } from '../censusName'

const censusNameErrorMessage = (t: TFunction, error: CensusNameError) => {
  if (error === 'required') {
    return t('members.censuses.name_error.required', { defaultValue: 'The census needs a name.' })
  }
  if (error === 'too_long') {
    return t('members.censuses.name_error.too_long', {
      defaultValue: 'The name is too long. Keep it to 60 characters or fewer.',
    })
  }
  return t('members.censuses.name_error.duplicate', { defaultValue: 'You already have a census with this name.' })
}

type CensusRenameFormProps = { census: Group; censuses: Group[]; onDone: () => void }

// Enter saves and Escape cancels; an unchanged name just closes the form.
const CensusRenameForm = ({ census, censuses, onDone }: CensusRenameFormProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const [name, setName] = useState(census.title)
  const updateGroup = useUpdateGroup()
  const unchanged = normalizeCensusName(name) === census.title
  const error = unchanged ? null : censusNameError(name, censuses, census.id)

  const save = () => {
    if (unchanged) return onDone()
    if (error) return
    const title = normalizeCensusName(name)
    updateGroup.mutate(
      { groupId: census.id, body: { title } },
      {
        onSuccess: () => {
          toast({
            title: t('members.censuses.renamed', {
              defaultValue: '"{{old}}" is now called "{{name}}".',
              old: census.title,
              name: title,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          onDone()
        },
        onError: () => {
          toast({
            title: t('members.censuses.rename_error', { defaultValue: 'Could not rename the census' }),
            type: 'error',
            duration: 3000,
            isClosable: true,
          })
        },
      }
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') save()
    if (event.key === 'Escape') onDone()
  }

  return (
    <FacetEditBox>
      <Field.Root invalid={!!error}>
        <Input
          size='sm'
          autoFocus
          aria-label={t('members.censuses.name_label', { defaultValue: 'Census name' })}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {error && <Field.ErrorText>{censusNameErrorMessage(t, error)}</Field.ErrorText>}
      </Field.Root>
      <Flex gap='2' justify='flex-end' mt='2'>
        <Button size='sm' variant='ghost' onClick={onDone}>
          {t('members.table.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button size='sm' disabled={!!error || updateGroup.isPending} onClick={save}>
          {t('members.censuses.save_name', { defaultValue: 'Save name' })}
        </Button>
      </Flex>
    </FacetEditBox>
  )
}

// The census list in edit mode: each row offers duplicate, rename and delete.
export const CensusEditList = ({ censuses }: { censuses: Group[] }) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { censusId, setCensus } = useCensusParam()
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Group | null>(null)
  const duplicateGroup = useDuplicateGroup()
  const deleteGroup = useDeleteGroup()

  // Refused writes (growth payment, signed members) explain themselves; anything else keeps the title.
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

  const duplicate = (census: Group) => {
    const title = nextDuplicateName(census.title, censuses)
    duplicateGroup.mutate(
      { groupId: census.id, title },
      {
        onSuccess: (id) => {
          toast({
            title: t('members.censuses.duplicated', {
              defaultValue: 'You duplicated "{{name}}" as "{{duplicate}}".',
              name: census.title,
              duplicate: title,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          setCensus(id)
        },
        onError: (error: Error) =>
          showWriteError(
            error,
            t('members.censuses.duplicate_error', { defaultValue: 'Could not duplicate the census' })
          ),
      }
    )
  }

  const confirmDelete = () => {
    const census = deleting
    deleteGroup.mutate(census.id, {
      onSuccess: () => {
        toast({
          title: t('members.censuses.deleted', {
            defaultValue: 'You deleted the census "{{name}}".',
            name: census.title,
          }),
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
        // The open census is gone: fall back to all members.
        if (censusId === census.id) setCensus(null)
        setDeleting(null)
      },
      onError: (error: Error) =>
        showWriteError(error, t('members.censuses.delete.error', { defaultValue: 'Could not delete the census' })),
    })
  }

  return (
    <>
      {censuses.map((census) =>
        renamingId === census.id ? (
          <CensusRenameForm key={census.id} census={census} censuses={censuses} onDone={() => setRenamingId(null)} />
        ) : (
          <FacetEditRow
            key={census.id}
            label={census.title}
            actions={[
              {
                label: t('members.censuses.duplicate_named', {
                  defaultValue: 'Duplicate "{{name}}"',
                  name: census.title,
                }),
                icon: CopyIcon,
                onClick: () => duplicate(census),
              },
              {
                label: t('members.censuses.rename_named', { defaultValue: 'Rename "{{name}}"', name: census.title }),
                icon: EditIcon,
                onClick: () => setRenamingId(census.id),
              },
              {
                label: t('members.censuses.delete_named', { defaultValue: 'Delete "{{name}}"', name: census.title }),
                icon: DeleteIcon,
                onClick: () => setDeleting(census),
              },
            ]}
          />
        )
      )}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={({ open }) => (!open ? setDeleting(null) : undefined)}
          title={t('members.censuses.delete.title', { defaultValue: 'Delete "{{name}}"?', name: deleting.title })}
          description={t('members.censuses.delete.description', { defaultValue: 'The members are not deleted.' })}
          // Only a census that votes use has a live-votes consequence worth warning about.
          warning={
            deleting.censusIds.length > 0
              ? t('members.censuses.delete.warning', {
                  defaultValue: 'Votes use this census: its members will no longer be able to vote in them.',
                })
              : undefined
          }
          confirmText={t('members.censuses.delete.confirm', { defaultValue: 'Delete census' })}
          cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
          loading={deleteGroup.isPending}
          onConfirm={confirmDelete}
        />
      )}
    </>
  )
}
