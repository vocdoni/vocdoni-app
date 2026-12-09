import {
  Alert,
  Box,
  Button,
  FieldErrorText as FormErrorMessage,
  FieldHelperText,
  FieldLabel as FormLabel,
  FieldRoot as FormControl,
  HStack,
  Input,
  Text,
  VStack,
} from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useElection } from '@vocdoni/react-components'
import { format } from 'date-fns'
import { type MutableRefObject, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ModalForm, useModalForm } from '~components/Form/ModalForm'
import { parseFormDateTime } from '~components/Process/Create/common'
import { useToast } from '~components/Toast'
import { MaxProcessDurationDays } from '~constants'
import { useVoteText } from '~i18n/use-vote-text'
import {
  endDateErrorRetryable,
  type EndDateErrorKind,
  type EndDateChange,
  type EndDateFailure,
} from '~queries/process-end-date-change'
import { endDateProblem, extensionBounds, MIN_LEAD_MS } from '~utils/end-date-extension'
import { useActions } from './ActionsContext'
import { trackProcessAction } from './track'
import { useNumberList } from './vote-questions'

type EndFormValues = { endDate: string; endTime: string }

/** The form's local date and time for an instant, as the two inputs take them. */
const formValuesOf = (value: string | Date): EndFormValues => {
  const date = new Date(value)
  return { endDate: format(date, 'yyyy-MM-dd'), endTime: format(date, 'HH:mm') }
}

const showPicker = (ref: MutableRefObject<HTMLInputElement | null>) => {
  if (ref.current && 'showPicker' in ref.current) ref.current.showPicker()
}

type Bounds = { min: Date; max: Date }

type ExtendEndDateFormProps = {
  open: boolean
  election: VotingProcessResponse
  bounds: Bounds
  now: Date
  failure?: EndDateFailure
  /** A failure another send can finish: the date stays as it was sent, and the form only resends it. */
  retrying: boolean
  pending: boolean
  onChange: (date: Date) => Promise<void>
  onRetry: () => Promise<void>
  /** Leaves retry mode: forgets the failure so the inputs unlock for another date. */
  onChooseAnother: () => void
}

/** The date and time inputs, prefilled with the current end, or the end a failed change sent, read-only to resend. */
const ExtendEndDateForm = ({
  open,
  election,
  bounds,
  now,
  failure,
  retrying,
  pending,
  onChange,
  onRetry,
  onChooseAnother,
}: ExtendEndDateFormProps) => {
  const { t } = useTranslation()
  const { dateAt } = useVoteText()
  const list = useNumberList()
  const toast = useToast()
  const { formRef, setIsSubmitting } = useModalForm()
  const dateRef = useRef<HTMLInputElement | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<EndFormValues>({ defaultValues: formValuesOf(failure?.endDate ?? election.endDate) })

  useEffect(() => {
    setIsSubmitting(isSubmitting || pending)
  }, [isSubmitting, pending, setIsSubmitting])

  // A failed send can carry another date than the one typed (the backend asks for its own to finish a change).
  useEffect(() => {
    if (failure) reset(formValuesOf(failure.endDate))
  }, [failure, reset])

  // A form still mounted at reopening keeps what was typed, so each opening starts from the current end.
  useEffect(() => {
    if (open && !failure) reset(formValuesOf(election.endDate))
  }, [open])

  const failedQuestions = election.questions
    .map((question, index) => ({ question, number: index + 1 }))
    .filter(({ question }) => failure?.failedQuestionIds.includes(question.id))

  // Says what happened in the organiser's words, never the backend's text. Shared by the field checks and the alert.
  const messageFor = (kind: EndDateErrorKind): string => {
    switch (kind) {
      case 'busy':
        return t('votes.manage.error.busy', {
          defaultValue: 'Another change is under way. Try again in a few seconds.',
        })
      case 'timeout':
        return t('votes.manage.error.timeout', {
          defaultValue: 'This is taking longer than expected. The state will update on its own.',
        })
      case 'unavailable':
        return t('votes.extend.error.unavailable', {
          defaultValue: 'This vote can no longer change its end date.',
        })
      case 'ended':
        return t('votes.extend.error.ended', { defaultValue: 'The vote has already ended, so its end cannot change.' })
      case 'closing':
        return t('votes.extend.error.closing', {
          defaultValue: 'The vote is too close to its end to be extended safely.',
        })
      case 'tooSoon':
        return t('votes.extend.error.too_soon', {
          defaultValue: 'The new end must be at least {{minutes}} minutes after the current one.',
          minutes: MIN_LEAD_MS / 60_000,
        })
      case 'tooLong':
        return t('votes.extend.error.too_long', {
          defaultValue: 'The vote can run for {{days}} days from its start at most.',
          days: MaxProcessDurationDays,
        })
      case 'unfinished':
        return t('votes.extend.error.unfinished', {
          defaultValue: 'An earlier change did not finish. Try again to finish it.',
        })
      case 'changed':
        return t('votes.extend.error.changed', {
          defaultValue: 'The vote changed while you were editing it. Check its end and try again.',
        })
      case 'partial':
        return t('votes.extend.error.partial', {
          defaultValue_one: 'Question {{numbers}} could not be extended. Try again to finish it.',
          defaultValue_other: 'Questions {{numbers}} could not be extended. Try again to finish them.',
          count: failedQuestions.length,
          numbers: list(failedQuestions),
        })
      case 'failed':
        return t('votes.extend.error.failed', { defaultValue: 'The end date could not be changed. Try again.' })
      case 'refused':
        return t('votes.extend.error.refused', {
          defaultValue: 'The end date could not be changed. Choose another end and try again.',
        })
      case 'other':
        return t('votes.error.other', { defaultValue: 'Something went wrong. Reload the page and try again.' })
    }
  }

  const timing = (_date: string, values: EndFormValues) => {
    if (!values.endDate || !values.endTime) return true
    const problem = endDateProblem(election, parseFormDateTime(values.endDate, values.endTime), now)
    return problem ? messageFor(problem) : true
  }

  // Shown only while the dialog is closed: an open one already says it in its alert.
  useEffect(() => {
    if (failure && !open) toast({ title: messageFor(failure.kind), type: 'error' })
  }, [failure])

  const dateRegister = register('endDate', {
    required: { value: true, message: t('form.error.field_is_required') },
    validate: timing,
  })
  // The timing check reads both fields, so a fixed time must clear a date error too.
  const timeRegister = register('endTime', {
    required: { value: true, message: t('form.error.field_is_required') },
    onChange: () => {
      if (errors.endDate) void trigger('endDate')
    },
  })

  const onSubmit = handleSubmit((values) => onChange(parseFormDateTime(values.endDate, values.endTime)))

  return (
    // The window is checked here, with its own messages: the browser's min and max would block the submit first.
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.stopPropagation()
        // A retry sends the failed end as it was: the inputs show it to the minute, and the timing check must not block it.
        if (retrying) {
          event.preventDefault()
          if (!pending) void onRetry()
          return
        }
        void onSubmit(event)
      }}
    >
      <VStack gap='4' align='stretch'>
        <Text textStyle='body-sm' color='fg.muted'>
          {t('votes.extend.current', {
            defaultValue: 'The vote now ends {{date}}.',
            date: dateAt(election.endDate),
          })}
        </Text>

        {failure && (
          <Alert.Root status='error'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{messageFor(failure.kind)}</Alert.Description>
            </Alert.Content>
            {retrying && (
              <Button type='button' variant='ghost' disabled={pending} onClick={onChooseAnother}>
                {t('votes.extend.choose_another', { defaultValue: 'Choose another date' })}
              </Button>
            )}
          </Alert.Root>
        )}

        <FormControl invalid={!!errors.endDate || !!errors.endTime}>
          <FormLabel htmlFor='extendEndDate'>
            {t('votes.extend.new_end', { defaultValue: 'New end date and time' })}
          </FormLabel>
          <HStack gap='4' align='start'>
            <Box flex='1'>
              <Input
                id='extendEndDate'
                {...dateRegister}
                ref={(element) => {
                  dateRegister.ref(element)
                  dateRef.current = element
                }}
                type='date'
                min={format(bounds.min, 'yyyy-MM-dd')}
                max={format(bounds.max, 'yyyy-MM-dd')}
                readOnly={retrying}
                onFocus={() => !retrying && showPicker(dateRef)}
              />
            </Box>
            <Box flex='1'>
              <Input
                type='time'
                aria-label={t('votes.extend.end_time', { defaultValue: 'New end time' })}
                readOnly={retrying}
                {...timeRegister}
              />
            </Box>
          </HStack>
          <FieldHelperText>
            {t('votes.extend.range', {
              defaultValue: 'Between {{min}} and {{max}}',
              min: dateAt(bounds.min),
              max: dateAt(bounds.max),
            })}
          </FieldHelperText>
          <FormErrorMessage>{errors.endDate?.message || errors.endTime?.message}</FormErrorMessage>
        </FormControl>

        {pending && (
          <Text textStyle='body-sm' color='fg.muted'>
            {t('votes.extend.pending', { defaultValue: 'This takes about a minute per question.' })}
          </Text>
        )}
      </VStack>
    </form>
  )
}

type ExtendEndDateDialogProps = {
  open: boolean
  onClose: () => void
  /** Where focus goes when it closes, when the menu item that opened it is gone. */
  finalFocusEl?: () => HTMLElement | null
  /** Owned by the menu, so a failure outlives the dialog and its menu item. */
  endDateChange: EndDateChange
}

/** Moves a live or paused vote's end later, sending the change through the menu's `endDateChange`. */
export const ExtendEndDateDialog = ({ open, onClose, finalFocusEl, endDateChange }: ExtendEndDateDialogProps) => {
  const { t } = useTranslation()
  const { election } = useElection()
  const { now } = useActions()
  const toast = useToast()
  const { change, retry, pending, lastFailure, reset } = endDateChange
  if (!election) return null

  const bounds = extensionBounds(election)
  // Only a failure that another send can finish keeps the date fixed: a refusal is for the organiser to change.
  const retrying = !!lastFailure && endDateErrorRetryable(lastFailure.kind)

  // Runs one send and closes the dialog once the end is set; a refusal or a failure stays on screen with the form.
  const send = async (attempt: () => Promise<{ ok: boolean } | undefined>) => {
    trackProcessAction('extend_end', election)
    const outcome = await attempt()
    if (!outcome?.ok) return
    reset()
    toast({
      title: t('votes.extend.done', { defaultValue: 'The end date was extended' }),
      type: 'success',
    })
    onClose()
  }

  return (
    <ModalForm
      isOpen={open && !!bounds}
      onClose={onClose}
      finalFocusEl={finalFocusEl}
      title={t('votes.extend.title', { defaultValue: 'Extend the end date' })}
      subtitle={t('votes.extend.subtitle', {
        defaultValue: 'Open questions stay open until the new end. The new end can only be later than the current one.',
      })}
      submitText={
        retrying
          ? t('votes.extend.retry', { defaultValue: 'Try again' })
          : t('votes.extend.submit', { defaultValue: 'Save the new end date' })
      }
    >
      {bounds && (
        <ExtendEndDateForm
          open={open}
          election={election}
          bounds={bounds}
          now={now}
          failure={lastFailure}
          retrying={retrying}
          pending={pending}
          onChange={(date) => send(() => change(date))}
          onRetry={() => send(retry)}
          onChooseAnother={reset}
        />
      )}
    </ModalForm>
  )
}
