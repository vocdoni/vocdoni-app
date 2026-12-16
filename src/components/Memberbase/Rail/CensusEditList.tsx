import { Button, Field, Flex, Input } from '@chakra-ui/react'
import { type KeyboardEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { FacetEditBox, FacetEditRow } from '~components/ui/FacetList'
import { useVoteText } from '~i18n/use-vote-text'
import { type Group, useDeleteGroup, useDuplicateGroup, useUpdateGroup } from '~src/queries/groups'
import { useCensusVotes } from '~src/queries/votes'
import { CopyIcon, DeleteIcon, EditIcon } from '~theme/icons'
import { type VoteRow, type VoteState } from '~utils/vote-state'
import { useCensusParam } from '../Members/membersNavigation'
import { censusNameErrorMessage } from '../censusErrors'
import { censusNameError, nextDuplicateName, normalizeCensusName } from '../censusName'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'
import { useSingleFlight } from '../useSingleFlight'

type CensusRenameFormProps = { census: Group; censuses: Group[]; onDone: (census: Group) => void }

// Enter saves and Escape cancels; an unchanged name just closes the form.
const CensusRenameForm = ({ census, censuses, onDone }: CensusRenameFormProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useCensusWriteErrorToast()
  const [name, setName] = useState(census.title)
  const updateGroup = useUpdateGroup()
  const flight = useSingleFlight()
  const unchanged = normalizeCensusName(name) === census.title
  const error = unchanged ? null : censusNameError(name, censuses, census.id)

  const save = () => {
    if (unchanged) return onDone(census)
    if (error || !flight.start()) return
    const title = normalizeCensusName(name)
    updateGroup.mutate(
      { groupId: census.id, body: { title } },
      {
        onSuccess: () => {
          flight.finish()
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
          onDone(census)
        },
        onError: (error: Error) => {
          flight.finish()
          showWriteError(error, t('members.censuses.rename_error', { defaultValue: 'Could not rename the census' }))
        },
      }
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') save()
    if (event.key === 'Escape') onDone(census)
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
        <Button size='sm' variant='ghost' onClick={() => onDone(census)}>
          {t('members.table.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button size='sm' disabled={!!error || updateGroup.isPending} onClick={save}>
          {t('members.censuses.save_name', { defaultValue: 'Save name' })}
        </Button>
      </Flex>
    </FacetEditBox>
  )
}

// Votes in these states still take the census's members, so deleting it changes them.
const IN_PROGRESS: VoteState[] = ['ready', 'live', 'paused']

// The census list in edit mode: each row offers duplicate, rename and delete.
export const CensusEditList = ({ censuses }: { censuses: Group[] }) => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useCensusWriteErrorToast()
  const { censusId, setCensus } = useCensusParam()
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Group | null>(null)
  // The votes that use the census being deleted, named in its warning.
  const deletingVotes = useCensusVotes(deleting?.id)
  const { text } = useVoteText()
  // The rename form unmounts with its row's Rename button, so focus goes back to that button once it returns.
  const focusRenameOf = useRef<string | null>(null)
  const duplicateGroup = useDuplicateGroup()
  const deleteGroup = useDeleteGroup()
  const duplicateFlight = useSingleFlight()
  const deleteFlight = useSingleFlight()

  const duplicate = (census: Group) => {
    if (!duplicateFlight.start()) return
    const title = nextDuplicateName(census.title, censuses)
    duplicateGroup.mutate(
      { groupId: census.id, title },
      {
        onSuccess: (id) => {
          duplicateFlight.finish()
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
        onError: (error: Error) => {
          duplicateFlight.finish()
          showWriteError(
            error,
            t('members.censuses.duplicate_error', { defaultValue: 'Could not duplicate the census' })
          )
        },
      }
    )
  }

  const confirmDelete = () => {
    const census = deleting
    if (!deleteFlight.start()) return
    deleteGroup.mutate(census.id, {
      onSuccess: () => {
        deleteFlight.finish()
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
      // A census with members who already signed for a vote in progress refuses to be deleted.
      onError: (error: Error) => {
        deleteFlight.finish()
        showWriteError(error, t('members.censuses.delete.error', { defaultValue: 'Could not delete the census' }))
      },
    })
  }

  const voteTitle = ({ process, state }: VoteRow) =>
    text(process.title) ||
    (state === 'draft' ? t('drafts.not_defined', { defaultValue: 'Not defined yet' }) : process.id)

  // Deleting only changes what votes use the census: a draft loses it and a vote in progress loses its members.
  // Until the votes are read in full, the census's own vote count is the only sign of them.
  const deleteWarning = (census: Group): string | undefined => {
    if (!deletingVotes.complete) {
      return census.censusIds.length > 0
        ? t('members.censuses.delete.warning', {
            defaultValue: 'Votes use this census: its members will no longer be able to vote in them.',
          })
        : undefined
    }
    const inProgress = deletingVotes.rows.filter(({ state }) => IN_PROGRESS.includes(state))
    const sentences: string[] = []
    if (inProgress.length) {
      sentences.push(
        t('members.censuses.delete.warning_live', {
          defaultValue:
            'Votes in progress use this census, and their members will no longer be able to vote in them: {{votes}}.',
          votes: inProgress.map((row) => `"${voteTitle(row)}"`).join(', '),
        })
      )
    }
    for (const row of deletingVotes.rows.filter(({ state }) => state === 'draft')) {
      sentences.push(
        t('members.censuses.delete.warning_draft', {
          defaultValue: 'The draft "{{name}}" will be left without a census.',
          name: voteTitle(row),
        })
      )
    }
    return sentences.join(' ') || undefined
  }

  return (
    <>
      {censuses.map((census) =>
        renamingId === census.id ? (
          <CensusRenameForm
            key={census.id}
            census={census}
            censuses={censuses}
            onDone={(done) => {
              focusRenameOf.current = done.id
              setRenamingId(null)
            }}
          />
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
                disabled: duplicateGroup.isPending,
              },
              {
                label: t('members.censuses.rename_named', { defaultValue: 'Rename "{{name}}"', name: census.title }),
                icon: EditIcon,
                onClick: () => setRenamingId(census.id),
                ref: (button) => {
                  if (button && focusRenameOf.current === census.id) {
                    focusRenameOf.current = null
                    button.focus()
                  }
                },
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
          warning={deleteWarning(deleting)}
          confirmText={t('members.censuses.delete.confirm', { defaultValue: 'Delete census' })}
          cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
          loading={deleteGroup.isPending}
          onConfirm={confirmDelete}
        />
      )}
    </>
  )
}
