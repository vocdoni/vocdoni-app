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
import { addHours, format } from 'date-fns'
import { type MutableRefObject, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ModalForm, useModalForm } from '~components/Form/ModalForm'
import { parseFormDateTime } from '~components/Process/Create/common'
import { useToast } from '~components/Toast'
import { useVoteText } from '~i18n/use-vote-text'
import {
  type EndDateChange,
  type EndDateErrorKind,
  type EndDateFailure,
  useEndDateErrorMessage,
} from '~queries/process-end-date-change'
import { type EndDateProblem, endDateProblem, extensionBounds } from '~utils/end-date-extension'
import { useActions } from './ActionsContext'
import { trackProcessAction } from './track'

type EndFormValues = { endDate: string; endTime: string }

/** The form's local date and time for an instant, as the two inputs take them. */
const formValuesOf = (value: string | Date): EndFormValues => {
  const date = new Date(value)
  return { endDate: format(date, 'yyyy-MM-dd'), endTime: format(date, 'HH:mm') }
}

/**
 * The form's date and time as an instant. On a repeated hour (DST fall-back) a wall time parses to its first occurrence;
 * when that is before the earliest end and its second occurrence reads the same, the second one is meant.
 */
const instantOf = (values: EndFormValues, min: Date): Date => {
  const parsed = parseFormDateTime(values.endDate, values.endTime)
  // An unparsable date has no wall time to compare, and the timing check reports it as invalid.
  if (isNaN(parsed.getTime()) || parsed >= min) return parsed
  const later = addHours(parsed, 1)
  return format(later, 'yyyy-MM-dd HH:mm') === format(parsed, 'yyyy-MM-dd HH:mm') ? later : parsed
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

/** The date and time inputs, prefilled with the earliest valid end, or the failed end to resend (read-only). */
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
  const message = useEndDateErrorMessage()
  const { formRef, setIsSubmitting } = useModalForm()
  const dateRef = useRef<HTMLInputElement | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<EndFormValues>({ defaultValues: formValuesOf(failure?.endDate ?? bounds.min) })

  useEffect(() => {
    setIsSubmitting(isSubmitting || pending)
  }, [isSubmitting, pending, setIsSubmitting])

  // A failed send can carry another date than the one typed (the backend asks for its own to finish a change).
  useEffect(() => {
    if (failure) reset(formValuesOf(failure.endDate))
  }, [failure, reset])

  // A form still mounted at reopening keeps what was typed, so each opening starts from the earliest valid end.
  useEffect(() => {
    if (open && !failure) reset(formValuesOf(bounds.min))
  }, [open])

  // Shared by the field checks and the alert.
  const messageFor = (kind: EndDateErrorKind | EndDateProblem) => message(kind, failure, election)

  const timing = (_date: string, values: EndFormValues) => {
    if (!values.endDate || !values.endTime) return true
    const problem = endDateProblem(election, instantOf(values, bounds.min), now)
    return problem ? messageFor(problem) : true
  }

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

  const onSubmit = handleSubmit((values) => onChange(instantOf(values, bounds.min)))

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
          <Alert.Root status={failure.kind === 'timeout' ? 'info' : 'error'} role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{messageFor(failure.kind)}</Alert.Description>
            </Alert.Content>
            {retrying && (
              <Button variant='ghost' disabled={pending} onClick={onChooseAnother}>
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
                onClick={() => !retrying && showPicker(dateRef)}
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
  const { text } = useVoteText()
  const { now } = useActions()
  const toast = useToast()
  const { change, retry, pending, lastFailure, reset } = endDateChange
  // A refusal is said once and not kept: the next opening shows the current end. A failure a resend can finish stays.
  useEffect(() => {
    if (!open && lastFailure && !lastFailure.retryable) reset()
  }, [open])
  if (!election) return null

  const bounds = extensionBounds(election)
  // Only a failure that another send can finish keeps the date fixed: a refusal is for the organiser to change.
  const retrying = !!lastFailure?.retryable

  // Runs one send and closes the dialog once the end is set; a refusal or a failure stays on screen with the form.
  const send = async (attempt: () => Promise<{ ok: boolean } | undefined>) => {
    trackProcessAction('extend_end', election)
    const outcome = await attempt()
    if (!outcome?.ok) return
    reset()
    // Shown once the dialog has closed, possibly after the organiser moved on to another vote: the title says which.
    toast({
      title: t('votes.extend.done', { defaultValue: 'The end date was extended' }),
      description: t('votes.extend.for_vote', { defaultValue: 'For “{{title}}”', title: text(election.title) }),
      type: 'success',
      duration: 7000,
      closable: true,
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
