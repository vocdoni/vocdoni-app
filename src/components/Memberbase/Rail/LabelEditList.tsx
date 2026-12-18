import { Button, Field, Flex, Input } from '@chakra-ui/react'
import { type KeyboardEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { FacetEditBox, FacetEditRow } from '~components/ui/FacetList'
import { type MemberLabel, useDeleteLabel, useRenameLabel } from '~src/queries/labels'
import { DeleteIcon, EditIcon } from '~theme/icons'
import { labelNameErrorMessage } from '../labelErrors'
import { labelNameError, normalizeLabelName } from '../labelName'
import { useLabelWriteErrorToast } from '../useLabelWriteErrorToast'
import { useSingleFlight } from '../useSingleFlight'

type LabelRenameFormProps = { label: MemberLabel; labels: MemberLabel[]; onDone: (label: MemberLabel) => void }

// Enter saves and Escape cancels; an unchanged name just closes the form.
const LabelRenameForm = ({ label, labels, onDone }: LabelRenameFormProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useLabelWriteErrorToast()
  const [name, setName] = useState(label.name)
  const renameLabel = useRenameLabel()
  const flight = useSingleFlight()
  const unchanged = normalizeLabelName(name) === label.name
  const problem = unchanged ? null : labelNameError(name, labels, label.id)
  const error = problem ? labelNameErrorMessage(t, problem) : undefined

  const save = () => {
    if (unchanged) return onDone(label)
    if (problem || !flight.start()) return
    const renamed = normalizeLabelName(name)
    renameLabel.mutate(
      { id: label.id, name: renamed },
      {
        onSuccess: () => {
          flight.finish()
          toast({
            title: t('members.labels.renamed', {
              defaultValue: '"{{old}}" is now called "{{name}}".',
              old: label.name,
              name: renamed,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          onDone(label)
        },
        onError: (error: Error) => {
          flight.finish()
          showWriteError(error, t('members.labels.rename_error', { defaultValue: 'Could not rename the label' }))
        },
      }
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') save()
    if (event.key === 'Escape') onDone(label)
  }

  return (
    <FacetEditBox>
      <Field.Root invalid={!!error}>
        <Input
          size='sm'
          autoFocus
          aria-label={t('members.labels.name_label', { defaultValue: 'Label name' })}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {error && <Field.ErrorText>{error}</Field.ErrorText>}
      </Field.Root>
      <Flex gap='2' justify='flex-end' mt='2'>
        <Button size='sm' variant='ghost' onClick={() => onDone(label)}>
          {t('members.table.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button size='sm' disabled={!!problem || renameLabel.isPending} onClick={save}>
          {t('members.labels.save_name', { defaultValue: 'Save name' })}
        </Button>
      </Flex>
    </FacetEditBox>
  )
}

type LabelEditListProps = { labels: MemberLabel[]; onDeleted: (id: string) => void }

// The label list in edit mode: each row offers rename and delete. Deleting takes the label off every member.
export const LabelEditList = ({ labels, onDeleted }: LabelEditListProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useLabelWriteErrorToast()
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<MemberLabel | null>(null)
  // The rename form unmounts with its row's Rename button, so focus goes back to that button once it returns.
  const focusRenameOf = useRef<string | null>(null)
  const deleteLabel = useDeleteLabel()
  const deleteFlight = useSingleFlight()

  const confirmDelete = () => {
    const label = deleting
    if (!deleteFlight.start()) return
    deleteLabel.mutate(label.id, {
      onSuccess: () => {
        deleteFlight.finish()
        toast({
          title: t('members.labels.deleted', {
            defaultValue: 'You deleted the label "{{name}}".',
            name: label.name,
          }),
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
        onDeleted(label.id)
        setDeleting(null)
      },
      onError: (error: Error) => {
        deleteFlight.finish()
        showWriteError(error, t('members.labels.delete_error', { defaultValue: 'Could not delete the label' }))
      },
    })
  }

  return (
    <>
      {labels.map((label) =>
        renamingId === label.id ? (
          <LabelRenameForm
            key={label.id}
            label={label}
            labels={labels}
            onDone={(done) => {
              focusRenameOf.current = done.id
              setRenamingId(null)
            }}
          />
        ) : (
          <FacetEditRow
            key={label.id}
            label={label.name}
            actions={[
              {
                label: t('members.labels.rename_named', { defaultValue: 'Rename "{{name}}"', name: label.name }),
                icon: EditIcon,
                onClick: () => setRenamingId(label.id),
                ref: (button) => {
                  if (button && focusRenameOf.current === label.id) {
                    focusRenameOf.current = null
                    button.focus()
                  }
                },
              },
              {
                label: t('members.labels.delete_named', { defaultValue: 'Delete "{{name}}"', name: label.name }),
                icon: DeleteIcon,
                onClick: () => setDeleting(label),
              },
            ]}
          />
        )
      )}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={({ open }) => (!open ? setDeleting(null) : undefined)}
          title={t('members.labels.delete.title', { defaultValue: 'Delete "{{name}}"?', name: deleting.name })}
          description={
            deleting.membersCount > 0
              ? t('members.labels.delete.description', {
                  count: deleting.membersCount,
                  defaultValue_one:
                    '1 member will lose this label. The members are not deleted and censuses do not change.',
                  defaultValue_other:
                    '{{count}} members will lose this label. The members are not deleted and censuses do not change.',
                })
              : t('members.labels.delete.description_none', {
                  defaultValue: 'No member has this label. Members are not deleted and censuses do not change.',
                })
          }
          confirmText={t('members.labels.delete.confirm', { defaultValue: 'Delete label' })}
          cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
          loading={deleteLabel.isPending}
          onConfirm={confirmDelete}
        />
      )}
    </>
  )
}
