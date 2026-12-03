import { Box, Button, Card, HStack, Icon, Switch, Text, VStack } from '@chakra-ui/react'
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { memo, useCallback, useId, useMemo, useState } from 'react'
import {
  Controller,
  FieldArrayWithId,
  FormProvider,
  useFieldArray,
  useFormContext,
  UseFormReturn,
  useWatch,
} from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { AddIcon } from '~theme/icons'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { MaxQuestionsPerProcess } from '~constants'
import { useAppEnv } from '~src/app-env'
import { defaultQuestion, Process } from '../common'
import { QuestionForm } from './QuestionForm'

const DeleteQuestionModal = ({ open, onOpenChange, removeQuestion }) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      layout='inline'
      title={t('process.create.question.delete.title', { defaultValue: 'Delete Question' })}
      description={t('process.create.question.delete.description', {
        defaultValue: 'Are you sure you want to delete this question?',
      })}
      open={open}
      onOpenChange={onOpenChange}
      cancelText={t('process.create.question.delete.cancel_button', { defaultValue: 'Cancel' })}
      confirmText={t('process.create.question.delete.delete_button', { defaultValue: 'Delete' })}
      onConfirm={removeQuestion}
    />
  )
}

type FormSwitchProps = {
  name: 'startPaused' | 'oneByOne' | 'showAllQuestions'
  label: string
  hint: string
  disabled?: boolean
}

const FormSwitch = ({ name, label, hint, disabled = false }: FormSwitchProps) => {
  const { control } = useFormContext<Process>()
  const helpId = useId()

  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Box>
          <Switch.Root
            name={field.name}
            checked={!!field.value}
            disabled={disabled}
            onCheckedChange={({ checked }) => field.onChange(checked)}
          >
            <Switch.HiddenInput onBlur={field.onBlur} aria-describedby={helpId} />
            {/* The stock control gap is 8px and the thumb is its only child: 0 keeps the stress theme clean */}
            <Switch.Control gap='0'>
              <Switch.Thumb />
            </Switch.Control>
            <Switch.Label>{label}</Switch.Label>
          </Switch.Root>
          <Text id={helpId} textStyle='caption' color='fg.muted' mt='1'>
            {hint}
          </Text>
        </Box>
      )}
    />
  )
}

/**
 * How voters see the questions, in one card above them. With the flag off only a draft that already made a choice
 * (started paused, or stored together) shows it, read-only, so the save keeps what the draft holds.
 */
const VoterLayoutCard = () => {
  const { t } = useTranslation()
  const { control } = useFormContext<Process>()
  const { QUESTION_BY_QUESTION: enabled } = useAppEnv()
  const startPaused = useWatch({ control, name: 'startPaused' })
  const draftTogether = useWatch({ control, name: 'draftTogether' })

  if (!enabled && !startPaused && !draftTogether) return null

  return (
    <Card.Root variant='section' size='sm' gap='4'>
      <Card.Header>
        <Card.Title>{t('process_create.voter_layout.title', { defaultValue: 'How voters answer' })}</Card.Title>
      </Card.Header>
      <FormSwitch
        name='oneByOne'
        label={t('process_create.one_by_one.label', { defaultValue: 'Question by question' })}
        hint={t('process_create.one_by_one.hint', {
          defaultValue: 'Voters answer one question per screen. Turn it off to show the questions on one screen.',
        })}
        disabled={!enabled}
      />
      <FormSwitch
        name='startPaused'
        label={t('process_create.start_paused.label', { defaultValue: 'Open the questions yourself' })}
        hint={t('process_create.start_paused.hint', {
          defaultValue:
            "The questions start paused. You open them one by one, in groups or all at once, from the vote's page.",
        })}
        disabled={!enabled}
      />
      {startPaused && (
        <FormSwitch
          name='showAllQuestions'
          label={t('process_create.show_all.label', { defaultValue: 'Show every question' })}
          hint={t('process_create.show_all.hint', {
            defaultValue:
              'Voters see every question on the voting page, including the ones not open yet. Turn it off to show only the questions open now.',
          })}
          disabled={!enabled}
        />
      )}
      {!enabled && (
        <Text textStyle='caption' color='fg.muted'>
          {t('process_create.voter_layout.locked', {
            defaultValue: "This draft already has these settings. You can't change them here.",
          })}
        </Text>
      )}
    </Card.Root>
  )
}

// Module constants: new ones on each render would change the drag context of every card
const keyboardSensorOptions = { coordinateGetter: sortableKeyboardCoordinates }
const questionModifiers = [restrictToVerticalAxis]

type QuestionCardsProps = {
  form: UseFormReturn<Process>
  fields: FieldArrayWithId<Process, 'questions'>[]
  onRemove: (index: number) => void
}

/**
 * The question cards, under their own form context: the form's context changes on every render and RHF hooks read it
 * even when given `control`, so a memo would not hold. Read form state below with useFormState and useWatch, since
 * `formState` and `watch()` from useFormContext would not update here.
 */
const QuestionCards = memo(({ form, fields, onRemove }: QuestionCardsProps) => (
  <FormProvider {...form}>
    {fields.map((field, index) => (
      <Box key={field.id}>
        <QuestionForm
          index={index}
          total={fields.length}
          onRemove={onRemove}
          questionId={field.id}
          control={form.control}
          setValue={form.setValue}
        />
      </Box>
    ))}
  </FormProvider>
))

QuestionCards.displayName = 'QuestionCards'

export const Questions = () => {
  const { t } = useTranslation()
  const form = useFormContext<Process>()
  const { control } = form
  // The cards' context: its methods never change, and they read form state through their own subscriptions
  const cardsForm = useMemo(() => form, [control])
  const [isDeleteQuestionModalOpen, setDeleteQuestionModalOpen] = useState(false)
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | null>(null)
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: 'questions',
  })

  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, keyboardSensorOptions))
  // A new array would hand every sortable card a new context, re-rendering them all
  const questionIds = useMemo(() => fields.map((field) => field.id), [fields])

  const canAddQuestion = fields.length < MaxQuestionsPerProcess
  const addQuestion = () => append(defaultQuestion)

  const removeQuestion = (index) => {
    remove(index)
    setDeleteQuestionModalOpen(false)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      const oldIndex = fields.findIndex((field) => field.id === active.id)
      const newIndex = fields.findIndex((field) => field.id === over.id)

      if (oldIndex !== -1 && newIndex !== -1) {
        move(oldIndex, newIndex)
      }
    }
  }

  // Stable, like every prop of the memoized question cards: a new one would re-render them all
  const onRemoveQuestion = useCallback((index: number | null) => {
    if (index === null) return
    setPendingDeleteIndex(index)
    setDeleteQuestionModalOpen(true)
  }, [])

  return (
    <VStack align='stretch' gap='4'>
      <VoterLayoutCard />
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        modifiers={questionModifiers}
      >
        <SortableContext items={questionIds} strategy={verticalListSortingStrategy}>
          <QuestionCards form={cardsForm} fields={fields} onRemove={onRemoveQuestion} />
        </SortableContext>
      </DndContext>
      <DeleteQuestionModal
        open={isDeleteQuestionModalOpen}
        onOpenChange={({ open }) => setDeleteQuestionModalOpen(open)}
        removeQuestion={() => removeQuestion(pendingDeleteIndex)}
      />

      <Button variant='outline' onClick={addQuestion} disabled={!canAddQuestion}>
        <HStack gap='2'>
          <Icon as={AddIcon} />
          <Text as='span'>
            <Trans i18nKey='process.create.question.add'>Add question</Trans>
          </Text>
        </HStack>
      </Button>
      {!canAddQuestion && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('process.create.question.limit_reached', {
            defaultValue: 'A voting process can have at most {{ max }} questions.',
            max: MaxQuestionsPerProcess,
          })}
        </Text>
      )}
    </VStack>
  )
}
