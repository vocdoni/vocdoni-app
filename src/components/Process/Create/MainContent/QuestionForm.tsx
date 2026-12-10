import {
  Box,
  Flex,
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  HStack,
  Icon,
  IconButton,
  Input,
  Text,
  VStack,
} from '@chakra-ui/react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { restrictToParentElement } from '@dnd-kit/modifiers'
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { memo } from 'react'
import { Control, Controller, useFieldArray, useFormState, UseFormSetValue, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CloseIcon, DragHandleIcon } from '~theme/icons'
import { DashboardBox } from '~components/Dashboard/Contents'
import Editor from '~components/Editor'
import { DragHandle } from '~components/ui/DragHandle'
import { Process, SelectorTypes } from '../common'
import { BlankChoiceSwitch } from './BlankChoiceSwitch'
import ExtendedQuestionEditor from './ExtendedQuestionEditor'
import { QuestionSettings } from './QuestionSettings'
import SelectionLimits from './SelectionLimits'
import SimpleQuestionEditor from './SimpleQuestionEditor'

interface QuestionFormProps {
  index: number
  /** How many questions the process has */
  total: number
  onRemove: (index: number) => void
  questionId: string
  control: Control<Process>
  setValue: UseFormSetValue<Process>
}

/**
 * One question card. Memoized with stable props, and it reads form state through name-scoped hooks
 * (useWatch, useFormState), never watch(): typing in a question re-renders no other card.
 */
export const QuestionForm = memo(({ index, total, onRemove, questionId, control, setValue }: QuestionFormProps) => {
  const { t } = useTranslation()
  const { errors } = useFormState({ control, name: `questions.${index}.title`, exact: true })
  const {
    fields: questionOptions,
    append,
    remove,
    move,
  } = useFieldArray({
    control,
    name: `questions.${index}.options`,
  })
  const [extendedInfo, questionType] = useWatch({
    control,
    name: [`questions.${index}.extendedInfo`, `questions.${index}.type`],
  })

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: questionId })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <DashboardBox>
        <HStack align='stretch' gap='4'>
          {/* Drag handle */}
          {total > 1 && (
            <DragHandle {...attributes} {...listeners} placement='start' dragging={isDragging}>
              <Icon as={DragHandleIcon} />
            </DragHandle>
          )}

          <VStack flex='1' minW='0' align='stretch' gap='2'>
            {/* Settings share the row with the question number, so the title and
                description below keep the full width */}
            <Flex align='center' gap='2' flexWrap='wrap'>
              <Text textStyle='body-sm' color='fg.muted'>
                {t('process.create.question.question_number', {
                  defaultValue: 'Question {{index}} of {{total}}',
                  index: index + 1,
                  total,
                })}
              </Text>
              <HStack gap='2' ms='auto' flexWrap='wrap' justify='flex-end'>
                <QuestionSettings index={index} control={control} setValue={setValue} />
                {total > 1 && (
                  <IconButton
                    aria-label={t('process_create.question.remove', 'Remove question')}
                    size='sm'
                    variant='ghost'
                    onClick={() => onRemove(index)}
                  >
                    <Icon as={CloseIcon} />
                  </IconButton>
                )}
              </HStack>
            </Flex>
            <FormControl invalid={!!errors.questions?.[index]?.title}>
              <Input
                placeholder={t('process_create.question.title.placeholder', 'Add a title to the question')}
                variant='inline'
                fontSize='lg'
                fontWeight='bold'
                {...control.register(`questions.${index}.title`, {
                  required: t('form.error.required', 'This field is required'),
                })}
              />
              <FormErrorMessage>{errors.questions?.[index]?.title?.message?.toString()}</FormErrorMessage>
            </FormControl>
            <Controller
              name={`questions.${index}.description`}
              control={control}
              render={({ field }) => (
                <Editor
                  onChange={field.onChange}
                  variant='inline'
                  placeholder={t(
                    'process_create.question.description.placeholder',
                    'Add the description of the question here (optional)...'
                  )}
                  defaultValue={field.value}
                />
              )}
            />
          </VStack>
        </HStack>

        {/* Selection limits */}
        {questionType === SelectorTypes.Multiple && (
          <SelectionLimits index={index} control={control} setValue={setValue} />
        )}

        {/* Options */}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => {
            const { active, over } = event

            if (over && active.id !== over.id) {
              const oldIndex = questionOptions.findIndex((field) => field.id === active.id)
              const newIndex = questionOptions.findIndex((field) => field.id === over.id)

              if (oldIndex !== -1 && newIndex !== -1) {
                // Move the field array items
                move(oldIndex, newIndex)
              }
            }
          }}
          modifiers={[restrictToParentElement]}
        >
          <SortableContext
            items={questionOptions.map((field) => field.id)}
            strategy={extendedInfo ? rectSortingStrategy : verticalListSortingStrategy}
          >
            {extendedInfo ? (
              <ExtendedQuestionEditor
                index={index}
                control={control}
                questionOptions={questionOptions}
                append={append}
                remove={remove}
              />
            ) : (
              <SimpleQuestionEditor
                index={index}
                control={control}
                questionOptions={questionOptions}
                append={append}
                remove={remove}
              />
            )}
          </SortableContext>
        </DndContext>

        <Box mt='2'>
          <BlankChoiceSwitch index={index} control={control} setValue={setValue} />
        </Box>
      </DashboardBox>
    </div>
  )
})

QuestionForm.displayName = 'QuestionForm'
