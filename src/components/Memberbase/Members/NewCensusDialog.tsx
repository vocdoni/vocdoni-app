import { Field, Input, NativeSelect, Stack } from '@chakra-ui/react'
import { useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ModalForm, useModalForm } from '~components/Form/ModalForm'
import { useToast } from '~components/Toast'
import { useAllGroups, useCreateGroup, useDuplicateGroup } from '~src/queries/groups'
import { useLabels } from '~src/queries/labels'
import { useCensusParam } from './membersNavigation'
import { type BulkSelection } from './useBulkSelection'
import { useTable } from '../TableProvider'
import { censusNameErrorMessage } from '../censusErrors'
import { censusNameError, normalizeCensusName } from '../censusName'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'

const FROM_SELECTION = 'selection'
const FROM_ALL_MEMBERS = 'all'
const FROM_CENSUS_PREFIX = 'census:'
const FROM_LABEL_PREFIX = 'label:'
const FROM_NONE = 'none'

type NewCensusFormData = { name: string; source: string }

const NewCensusForm = ({ selection }: { selection: BulkSelection }) => {
  const { t } = useTranslation()
  const toast = useToast()
  const showWriteError = useCensusWriteErrorToast()
  const { formRef, setIsSubmitting, onClose } = useModalForm()
  const { resetSelectedRows } = useTable()
  const { setCensus } = useCensusParam()
  const { data } = useAllGroups()
  const censuses = data?.censuses ?? []
  const { data: labelsData } = useLabels()
  const labels = labelsData?.labels ?? []
  const createGroup = useCreateGroup()
  const duplicateGroup = useDuplicateGroup()
  // A ref, not the mutation state: a second Enter can arrive before React re-renders.
  const submitting = useRef(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewCensusFormData>({ defaultValues: { name: '', source: FROM_SELECTION } })

  useEffect(() => {
    setIsSubmitting(isSubmitting)
  }, [isSubmitting, setIsSubmitting])

  // Creates the census and says how many members it got, so the toast can state it.
  const create = async (title: string, source: string): Promise<{ id: string; count: number }> => {
    if (source === FROM_ALL_MEMBERS) {
      const group = await createGroup.mutateAsync({ title, includeAllMembers: true })
      return { id: group.id, count: group.membersCount }
    }
    if (source.startsWith(FROM_CENSUS_PREFIX)) {
      const groupId = source.slice(FROM_CENSUS_PREFIX.length)
      const id = await duplicateGroup.mutateAsync({ groupId, title })
      return { id, count: censuses.find((census) => census.id === groupId)?.membersCount ?? 0 }
    }
    // Every member the list matches: a filter the backend resolves, unless the list has no filter at all
    if (source === FROM_SELECTION && selection.allMatching) {
      const body = selection.unfiltered ? { title, includeAllMembers: true } : { title, filter: selection.filter }
      const group = await createGroup.mutateAsync(body)
      return { id: group.id, count: group.membersCount }
    }
    if (source === FROM_NONE) {
      const group = await createGroup.mutateAsync({ title, memberIDs: [] })
      return { id: group.id, count: group.membersCount }
    }
    if (source.startsWith(FROM_LABEL_PREFIX)) {
      const labelId = source.slice(FROM_LABEL_PREFIX.length)
      const group = await createGroup.mutateAsync({ title, filter: { labels: [labelId] } })
      return { id: group.id, count: group.membersCount }
    }
    const group = await createGroup.mutateAsync({ title, memberIDs: selection.ids })
    return { id: group.id, count: group.membersCount }
  }

  const onSubmit = async ({ name, source }: NewCensusFormData) => {
    if (submitting.current) return
    submitting.current = true
    const title = normalizeCensusName(name)
    try {
      const { id, count } = await create(title, source)
      toast({
        title:
          count === 0
            ? t('members.censuses.created_empty', {
                defaultValue: 'You created the census "{{name}}". It has no members yet.',
                name: title,
              })
            : t('members.censuses.created', {
                defaultValue: 'You created the census "{{name}}". It has {{count}} member.',
                defaultValue_other: 'You created the census "{{name}}". It has {{count}} members.',
                name: title,
                count,
              }),
        type: 'success',
        duration: 3000,
        isClosable: true,
      })
      resetSelectedRows()
      setCensus(id)
      onClose()
    } catch (error) {
      showWriteError(
        error as Error,
        t('members.censuses.create_error', { defaultValue: 'Could not create the census' })
      )
    } finally {
      submitting.current = false
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit(onSubmit)}>
      <Stack gap='4'>
        <Field.Root invalid={!!errors.name}>
          <Field.Label>{t('members.censuses.name_label', { defaultValue: 'Census name' })}</Field.Label>
          <Input
            placeholder={t('members.censuses.new.name_placeholder', { defaultValue: 'For example, Autumn assembly' })}
            {...register('name', {
              validate: (value) => {
                const error = censusNameError(value, censuses)
                return error ? censusNameErrorMessage(t, error) : true
              },
            })}
          />
          <Field.ErrorText>{errors.name?.message}</Field.ErrorText>
        </Field.Root>
        <Field.Root>
          <Field.Label>{t('members.censuses.new.start_with', { defaultValue: 'Start with' })}</Field.Label>
          <NativeSelect.Root>
            <NativeSelect.Field {...register('source')}>
              <option value={FROM_SELECTION}>
                {t('members.censuses.new.from_selection', {
                  defaultValue: 'The selected member',
                  defaultValue_other: 'The {{count}} selected members',
                  count: selection.count,
                })}
              </option>
              <option value={FROM_NONE}>{t('members.censuses.new.from_none', { defaultValue: 'No members' })}</option>
              <option value={FROM_ALL_MEMBERS}>
                {t('members.censuses.new.from_all', { defaultValue: 'All members' })}
              </option>
              {labels.map((label) => (
                <option key={label.id} value={`${FROM_LABEL_PREFIX}${label.id}`} disabled={label.membersCount === 0}>
                  {t('members.censuses.new.from_label', {
                    defaultValue: 'Label "{{name}}"',
                    name: label.name,
                  })}
                </option>
              ))}
              {censuses.map((census) => (
                <option key={census.id} value={`${FROM_CENSUS_PREFIX}${census.id}`}>
                  {t('members.censuses.new.from_census', {
                    defaultValue: 'The members of "{{name}}"',
                    name: census.title,
                  })}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
      </Stack>
    </form>
  )
}

type NewCensusDialogProps = {
  isOpen: boolean
  onClose: () => void
  selection: BulkSelection
}

// Mounted only while open, so each opening starts from an empty form.
export const NewCensusDialog = ({ isOpen, onClose, selection }: NewCensusDialogProps) => {
  const { t } = useTranslation()
  if (!isOpen) return null

  return (
    <ModalForm
      isOpen
      onClose={onClose}
      title={t('members.censuses.new.title', { defaultValue: 'New census' })}
      submitText={t('members.censuses.new.submit', { defaultValue: 'Create census' })}
    >
      <NewCensusForm selection={selection} />
    </ModalForm>
  )
}
