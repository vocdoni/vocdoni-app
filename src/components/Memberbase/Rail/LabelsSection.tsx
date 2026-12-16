import { Button } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FacetCreate, FacetHint, FacetItem, FacetSection } from '~components/ui/FacetList'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { useCreateLabel, useLabels } from '~src/queries/labels'
import { useMembersSummary } from '~src/queries/members'
import { labelNameErrorMessage } from '../labelErrors'
import { labelNameError } from '../labelName'
import { useLabelWriteErrorToast } from '../useLabelWriteErrorToast'
import { useCensusParam, useMemberFilters } from '../Members/membersNavigation'
import { LabelEditList } from './LabelEditList'

// The labels as a multiple-choice filter of the members list. In a census each count is the census's own, and
// no count shows until the census summary has it.
export const LabelsSection = () => {
  const { t } = useTranslation()
  const { censusId } = useCensusParam()
  const { labels: selectedIds, toggleLabel } = useMemberFilters()
  const { data, isLoading, error } = useLabels()
  const { data: summary } = useMembersSummary({ groupId: censusId ?? undefined })
  const createLabel = useCreateLabel()
  const showWriteError = useLabelWriteErrorToast()
  const [editing, setEditing] = useState(false)
  const labels = data?.labels ?? []
  const hasError = !!error && !isLoading
  const atLimit = !!data && labels.length >= data.max
  // Edit mode ends with the last label: there is nothing left to edit.
  const editMode = editing && labels.length > 0
  // A label created later must not open straight into edit mode.
  useEffect(() => {
    if (!isLoading && labels.length === 0) setEditing(false)
  }, [isLoading, labels.length])

  // The create field unmounts at the limit, so focus moves to the edit toggle, the next step.
  const editToggle = useRef<HTMLButtonElement>(null)
  const focusEditToggle = useRef(false)
  useEffect(() => {
    if (atLimit && focusEditToggle.current) editToggle.current?.focus()
    focusEditToggle.current = false
  }, [atLimit])

  const create = (name: string) =>
    createLabel.mutateAsync(name).then(
      () => {
        focusEditToggle.current = true
        return true
      },
      (error: Error) => {
        showWriteError(error, t('members.labels.create_error', { defaultValue: 'Could not create the label' }))
        return false
      }
    )

  const validate = (name: string) => {
    const problem = labelNameError(name, labels)
    return problem ? labelNameErrorMessage(t, problem) : undefined
  }

  const countOf = (id: string, membersCount: number) => (censusId ? summary?.labels?.[id] : membersCount)

  return (
    <FacetSection title={t('members.labels.title', { defaultValue: 'Labels' })}>
      {isLoading && <ListLoader />}
      <ListStateAlert
        show={hasError}
        title={t('members.labels.load_error', { defaultValue: 'Could not load the labels' })}
        error={error}
      />
      {data && labels.length === 0 && (
        <FacetHint>
          {t('members.labels.empty', { defaultValue: 'You have no labels yet. Create the first one below.' })}
        </FacetHint>
      )}
      {editMode ? (
        <LabelEditList
          labels={labels}
          onDeleted={(id) => {
            if (selectedIds.includes(id)) toggleLabel(id)
          }}
        />
      ) : (
        labels.map((label) => (
          <FacetItem
            key={label.id}
            mode='multiple'
            label={label.name}
            count={countOf(label.id, label.membersCount)}
            selected={selectedIds.includes(label.id)}
            onSelect={() => toggleLabel(label.id)}
          />
        ))
      )}
      {data &&
        (atLimit ? (
          <FacetHint>
            {t('members.labels.limit_hint', {
              count: data.max,
              defaultValue_one: 'You already have {{count}} label, the maximum. To create another, delete it first.',
              defaultValue_other: 'You already have {{count}} labels, the maximum. To create one, delete one first.',
            })}
          </FacetHint>
        ) : (
          <FacetCreate
            label={t('members.labels.create_name', { defaultValue: 'New label name' })}
            placeholder={t('members.labels.create_placeholder', { defaultValue: 'New label' })}
            submitLabel={t('members.labels.create_submit', { defaultValue: 'Create' })}
            validate={validate}
            onCreate={create}
          />
        ))}
      {labels.length > 0 && (
        <Button
          ref={editToggle}
          variant='link'
          size='xs'
          alignSelf='flex-start'
          ms='2'
          onClick={() => setEditing(!editMode)}
        >
          {editMode
            ? t('members.labels.edit_done', { defaultValue: 'Done, back to the list' })
            : t('members.labels.edit', { defaultValue: 'Edit labels' })}
        </Button>
      )}
    </FacetSection>
  )
}
