import { Button, Card, Field, Flex, Grid, Icon, Input, Stack, Text } from '@chakra-ui/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MemberMatchReason } from '~queries/member-imports'
import { InfoIcon, WarningIcon } from '~theme/icons'
import { type MemberFieldId, useMemberFields } from '../fields'
import type { DroppableField, ProblemKind, ReviewRow } from './checkPlan'
import {
  type DuplicateGroup,
  hasInvalidPassword,
  hasNoName,
  isValidEmail,
  isValidPhone,
  type MemberRecord,
} from './detectIssues'

/** The field a problem's inline fix edits */
const PROBLEM_FIELD: Partial<Record<ProblemKind, MemberFieldId>> = {
  invalid_email: 'email',
  invalid_phone: 'phone',
  invalid_birth_date: 'birthDate',
  no_name: 'name',
  invalid_password: 'password',
}

/** The field a problem can be imported without */
const WITHOUT: Partial<Record<ProblemKind, DroppableField>> = {
  invalid_email: 'email',
  invalid_phone: 'phone',
  invalid_birth_date: 'birthDate',
}

/** A row answered here that no longer needs a look, listed under To review until it is looked at again */
export type Answer = { kind: 'fixed' } | { kind: 'without'; fields: DroppableField[] } | { kind: 'out' }

/** The words the check step and its download use for a review row */
export const useCheckTexts = () => {
  const { t } = useTranslation()

  return {
    problemHeader: t('members.import.check.problem_header', { defaultValue: 'Problem' }),
    problem: {
      invalid_email: t('members.import.check.problem_email', {
        defaultValue: 'This email isn’t valid. Fix it, or import without it.',
      }),
      invalid_phone: t('members.import.check.problem_phone', {
        defaultValue: 'This phone number isn’t valid. Use digits, with the country code (+34…) if it’s from abroad.',
      }),
      invalid_birth_date: t('members.import.check.problem_birth_date', {
        defaultValue: 'This birth date isn’t valid. Fix it, or import without it.',
      }),
      no_name: t('members.import.check.problem_name', {
        defaultValue: 'Add their name or surname, or the row isn’t imported.',
      }),
      invalid_password: t('members.import.check.problem_password', {
        defaultValue:
          'This password is too weak: use at least 6 characters, including a letter and a number, or the row isn’t imported.',
      }),
      duplicate_in_file: t('members.import.check.problem_duplicate', {
        defaultValue: 'This member is in the file more than once. Keep one of the rows, or leave them all out.',
      }),
    } satisfies Record<ProblemKind, string>,
    reason: {
      multipleMatches: t('members.import.check.reason_multiple', {
        defaultValue: 'Several members in your list could be this one.',
      }),
      nameMismatch: t('members.import.check.reason_name_mismatch', {
        defaultValue: 'A member you have shares this email, with another name.',
      }),
      nameMatch: t('members.import.check.reason_name_match', {
        defaultValue: 'A member you have has this name, but other details differ.',
      }),
      identifierConflict: t('members.import.check.reason_identifier', {
        defaultValue: 'Its member number or national ID differs from the member it would update.',
      }),
      duplicateInFile: t('members.import.check.reason_duplicate', {
        defaultValue: 'Another row of the file may be the same member.',
      }),
      censusConflict: t('members.import.check.reason_census', {
        defaultValue: 'Importing it would add a second entry for someone already in a census.',
      }),
    } satisfies Record<MemberMatchReason, string>,
    answeredWithout: {
      email: t('members.import.check.answered_without_email', { defaultValue: 'Imported without email' }),
      phone: t('members.import.check.answered_without_phone', { defaultValue: 'Imported without the phone number' }),
      birthDate: t('members.import.check.answered_without_birth_date', {
        defaultValue: 'Imported without birth date',
      }),
    } satisfies Record<DroppableField, string>,
    reasonUnknown: t('members.import.check.reason_unknown', { defaultValue: 'Needs a check in Members.' }),
    without: {
      email: t('members.import.check.without_email', { defaultValue: 'Import it without email' }),
      phone: t('members.import.check.without_phone', { defaultValue: 'Import it without the phone number' }),
      birthDate: t('members.import.check.without_birth_date', { defaultValue: 'Import it without birth date' }),
    } satisfies Record<DroppableField, string>,
  }
}

/** The label of a member field, as the form names it */
export const useFieldLabel = () => {
  const fields = useMemberFields()
  return (field: string) => fields.find((entry) => entry.id === field)?.label ?? field
}

type FixInputProps = {
  field: MemberFieldId
  label: string
  value: string
  /** The `row:field` key the list reads to move focus */
  fixKey: string
  /** An open problem the check reports for this value, until a re-check clears it */
  serverError?: string
  validate: (value: string) => string | undefined
  onSave: (value: string) => void
}

/** The inline fix of one value: Enter and "Save the fix" both save it, and an invalid value stays in the field */
const FixInput = ({ field, label, value, fixKey, serverError, validate, onSave }: FixInputProps) => {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string>()
  const shown = error ?? serverError

  const save = () => {
    const next = draft.trim()
    const message = validate(next)
    setError(message)
    if (!message) onSave(next)
  }

  return (
    <Field.Root invalid={!!shown}>
      <Field.Label>{label}</Field.Label>
      <Flex gap='2' wrap='wrap'>
        <Input
          data-fix={fixKey}
          size='sm'
          flex='1'
          minW='0'
          // A password is never shown, not even from the organizer's own file
          type={field === 'password' ? 'password' : 'text'}
          autoComplete={field === 'password' ? 'new-password' : 'off'}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            save()
          }}
        />
        <Button type='button' size='sm' variant='outline' onClick={save}>
          {t('members.import.check.save_fix', { defaultValue: 'Save the fix' })}
        </Button>
      </Flex>
      {shown && <Field.ErrorText>{shown}</Field.ErrorText>}
    </Field.Root>
  )
}

export type CheckReviewCardProps = {
  item: ReviewRow
  /** The row number in the admin's spreadsheet */
  rowNumber: number
  record: MemberRecord
  onFix: (row: number, field: MemberFieldId, value: string) => void
  onWithout: (row: number, field: DroppableField, without: boolean) => void
  onOut: (row: number, out: boolean) => void
  /** Puts a row left out back to review */
  onRestore: (row: number) => void
  /** Moves focus on after a value is saved */
  onNext: (row: number, field: MemberFieldId) => void
}

/** A row the check keeps for the admin: a fix row with its inline fixes, or a row queued for Members */
export const CheckReviewCard = ({
  item,
  rowNumber,
  record,
  onFix,
  onWithout,
  onOut,
  onRestore,
  onNext,
}: CheckReviewCardProps) => {
  const { t } = useTranslation()
  const texts = useCheckTexts()
  const labelOf = useFieldLabel()
  const nameId = useId()
  const { row, out } = item
  const name = [record.name, record.surname].filter(Boolean).join(' ')

  // The rules the file's own check applies, on the value as typed
  const validate = (field: MemberFieldId, value: string) => {
    const edited: MemberRecord = { ...record, [field]: value }
    if (field === 'email' && value && !isValidEmail(value)) return texts.problem.invalid_email
    if (field === 'phone' && value && !isValidPhone(value)) return texts.problem.invalid_phone
    if (field === 'name' && hasNoName(edited)) return texts.problem.no_name
    if (field === 'password' && hasInvalidPassword(edited)) return texts.problem.invalid_password
    return undefined
  }

  const save = (field: MemberFieldId, value: string) => {
    if (value !== (record[field] ?? '').trim()) onFix(row, field, value)
    onNext(row, field)
  }

  return (
    <Card.Body role='group' aria-labelledby={nameId} data-row={row}>
      <Grid templateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr)' }} gap='4'>
        <Stack gap='0.5' minW='0'>
          <Text textStyle='figure' color='fg.muted'>
            {t('members.import.check.row', { row: rowNumber, defaultValue: 'Row {{row}}' })}
          </Text>
          {/* ph-no-capture: the name and number are the members' own data */}
          <Text id={nameId} textStyle='body-strong' truncate className='ph-no-capture'>
            {name || t('members.import.check.no_name', { defaultValue: 'No name' })}
          </Text>
          {record.memberNumber && (
            <Text textStyle='caption' color='fg.subtle' className='ph-no-capture'>
              {t('members.import.check.member_number', { number: record.memberNumber, defaultValue: 'No. {{number}}' })}
            </Text>
          )}
        </Stack>

        <Stack gap='3' minW='0'>
          {item.kind === 'fix' ? (
            item.problems.map((problem) => {
              const field = PROBLEM_FIELD[problem]
              // A birth date still invalid after a re-check is shown as the field's error, not twice
              const asError = !out && problem === 'invalid_birth_date'
              return (
                <Stack key={problem} gap='2'>
                  {!asError && (
                    <Flex gap='1.5' align='flex-start'>
                      <Icon
                        as={out ? InfoIcon : WarningIcon}
                        color={out ? 'fg.muted' : 'fg.warning'}
                        flexShrink={0}
                        aria-hidden
                      />
                      <Text textStyle='body-sm' color={out ? 'fg.muted' : 'fg.warning'}>
                        {texts.problem[problem]}
                      </Text>
                    </Flex>
                  )}
                  {field && !out && (
                    <FixInput
                      key={`${field}:${record[field] ?? ''}`}
                      field={field}
                      label={labelOf(field)}
                      value={record[field] ?? ''}
                      fixKey={`${row}:${field}`}
                      serverError={asError ? texts.problem.invalid_birth_date : undefined}
                      validate={(value) => validate(field, value)}
                      onSave={(value) => save(field, value)}
                    />
                  )}
                </Stack>
              )
            })
          ) : (
            <>
              <Flex gap='1.5' align='flex-start'>
                <Icon as={InfoIcon} color='fg.muted' flexShrink={0} aria-hidden />
                <Text textStyle='body-sm' color='fg.muted'>
                  {item.reason ? texts.reason[item.reason] : texts.reasonUnknown}
                </Text>
              </Flex>
              {!out && (
                <Text textStyle='caption' color='fg.subtle'>
                  {t('members.import.check.queued_note', {
                    defaultValue: 'You will review this in Members, after the import.',
                  })}
                </Text>
              )}
            </>
          )}
        </Stack>

        {out ? (
          <Flex gap='3' align='center' wrap='wrap' alignSelf='start'>
            <Text textStyle='body-sm' color='fg.muted'>
              {t('members.import.check.not_imported', { defaultValue: 'Not imported' })}
            </Text>
            <Button type='button' variant='text-action' onClick={() => onRestore(row)}>
              {t('members.import.check.look_again', { defaultValue: 'Look at it again' })}
            </Button>
          </Flex>
        ) : (
          <Stack gap='2' alignSelf='start'>
            {item.kind === 'fix' &&
              item.problems.map((problem) => {
                const field = WITHOUT[problem]
                return field ? (
                  <Button
                    key={problem}
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() => onWithout(row, field, true)}
                  >
                    {texts.without[field]}
                  </Button>
                ) : null
              })}
            <Button type='button' size='sm' variant='outline' onClick={() => onOut(row, true)}>
              {t('members.import.check.dont_import', { defaultValue: 'Don’t import it' })}
            </Button>
          </Stack>
        )}
      </Grid>
    </Card.Body>
  )
}

export type AnsweredCardProps = {
  row: number
  rowNumber: number
  record: MemberRecord
  answer: Answer
  /** Takes back one value the row was imported without */
  onRestore: (field: DroppableField) => void
  /** Puts a row left out back to the check */
  onPutBack: () => void
}

/** A row answered here that no longer needs a look: muted, with an undo for each value it was imported without or left out */
export const AnsweredCard = ({ row, rowNumber, record, answer, onRestore, onPutBack }: AnsweredCardProps) => {
  const { t } = useTranslation()
  const texts = useCheckTexts()
  const nameId = useId()
  const name = [record.name, record.surname].filter(Boolean).join(' ')

  return (
    <Card.Body role='group' aria-labelledby={nameId} data-row={row}>
      <Grid templateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) minmax(0, 2fr)' }} gap='4'>
        <Stack gap='0.5' minW='0'>
          <Text textStyle='figure' color='fg.muted'>
            {t('members.import.check.row', { row: rowNumber, defaultValue: 'Row {{row}}' })}
          </Text>
          <Text id={nameId} textStyle='body-strong' truncate className='ph-no-capture'>
            {name || t('members.import.check.no_name', { defaultValue: 'No name' })}
          </Text>
        </Stack>
        <Stack gap='2' minW='0' alignSelf='start'>
          {answer.kind === 'out' ? (
            <Flex gap='3' align='center' wrap='wrap'>
              <Text textStyle='body-sm' color='fg.muted'>
                {t('members.import.check.not_imported', { defaultValue: 'Not imported' })}
              </Text>
              <Button type='button' variant='text-action' onClick={onPutBack}>
                {t('members.import.check.look_again', { defaultValue: 'Look at it again' })}
              </Button>
            </Flex>
          ) : answer.kind === 'fixed' ? (
            <Flex gap='1.5' align='flex-start'>
              <Icon as={InfoIcon} color='fg.muted' flexShrink={0} aria-hidden />
              <Text textStyle='body-sm' color='fg.muted'>
                {t('members.import.check.answered_fixed', { defaultValue: 'Fixed' })}
              </Text>
            </Flex>
          ) : (
            answer.fields.map((field) => (
              <Flex key={field} gap='3' align='center' wrap='wrap'>
                <Flex gap='1.5' align='flex-start'>
                  <Icon as={InfoIcon} color='fg.muted' flexShrink={0} aria-hidden />
                  <Text textStyle='body-sm' color='fg.muted'>
                    {texts.answeredWithout[field]}
                  </Text>
                </Flex>
                <Button type='button' variant='text-action' onClick={() => onRestore(field)}>
                  {t('members.import.check.look_again', { defaultValue: 'Look at it again' })}
                </Button>
              </Flex>
            ))
          )}
        </Stack>
      </Grid>
    </Card.Body>
  )
}

export type DuplicateCardProps = {
  group: DuplicateGroup
  /** The row the card sits at in the list: its `data-row`, which the focus order reads */
  placedAt: number
  records: MemberRecord[]
  rowNumberOf: (row: number) => number
  /** The row the group keeps: chosen, or the only row not left out */
  keptRow?: number
  /** The rows left out by the admin */
  out: Set<number>
  onKeep: (groupId: string, row: number | null) => void
  onOut: (row: number, out: boolean) => void
}

/** The rows of a file duplicate, as one card: the admin keeps one row, or leaves them all out */
export const DuplicateCard = ({
  group,
  placedAt,
  records,
  rowNumberOf,
  keptRow,
  out,
  onKeep,
  onOut,
}: DuplicateCardProps) => {
  const { t } = useTranslation()
  const texts = useCheckTexts()
  const labelOf = useFieldLabel()
  const open = keptRow === undefined && group.rows.some((row) => !out.has(row))

  return (
    <Card.Body data-row={placedAt}>
      <Stack gap='3'>
        {open && (
          <Flex gap='1.5' align='flex-start'>
            <Icon as={WarningIcon} color='fg.warning' flexShrink={0} aria-hidden />
            <Text textStyle='body-sm' color='fg.warning'>
              {texts.problem.duplicate_in_file}
            </Text>
          </Flex>
        )}
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.import.check.duplicate_same', {
            fields: group.keys.map((key) => labelOf(key).toLowerCase()).join(', '),
            defaultValue: 'Same {{fields}}',
          })}
        </Text>
        {/* ph-no-capture: the rows are the members' own data */}
        <Stack as='ul' gap='3' className='ph-no-capture'>
          {group.rows.map((row) => {
            const record = records[row]
            const number = rowNumberOf(row)
            const values = [record.name, record.surname, record.email, record.memberNumber].filter(Boolean).join(' · ')
            const state = keptRow === row ? 'kept' : keptRow !== undefined ? 'dropped' : out.has(row) ? 'out' : 'open'
            return (
              <Flex as='li' key={row} gap='3' align='center' wrap='wrap'>
                <Text textStyle='figure' color='fg.muted' flexShrink={0}>
                  {t('members.import.check.row', { row: number, defaultValue: 'Row {{row}}' })}
                </Text>
                <Text textStyle='body-sm' color='fg.muted' truncate flex='1' minW='0'>
                  {values}
                </Text>
                {state === 'open' ? (
                  <Flex gap='2' wrap='wrap'>
                    {/* The names carry the row, so each button is told apart; they still start with the visible text */}
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      aria-label={t('members.import.check.keep_this_row', {
                        row: number,
                        defaultValue: 'Keep this one, row {{row}}',
                      })}
                      onClick={() => onKeep(group.id, row)}
                    >
                      {t('members.import.check.keep_this', { defaultValue: 'Keep this one' })}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      aria-label={t('members.import.check.dont_import_row', {
                        row: number,
                        defaultValue: 'Don’t import it, row {{row}}',
                      })}
                      onClick={() => onOut(row, true)}
                    >
                      {t('members.import.check.dont_import', { defaultValue: 'Don’t import it' })}
                    </Button>
                  </Flex>
                ) : (
                  <Flex gap='3' align='center' wrap='wrap'>
                    <Text textStyle='body-sm' color='fg.muted'>
                      {state === 'kept'
                        ? t('members.import.check.kept', { defaultValue: 'Kept' })
                        : t('members.import.check.not_imported', { defaultValue: 'Not imported' })}
                    </Text>
                    <Button
                      type='button'
                      variant='text-action'
                      aria-label={t('members.import.check.look_again_row', {
                        row: number,
                        defaultValue: 'Look at it again, row {{row}}',
                      })}
                      onClick={() => {
                        if (state === 'out') return onOut(row, false)
                        onKeep(group.id, null)
                        // A row left out before the keep comes back with the group
                        if (out.has(row)) onOut(row, false)
                      }}
                    >
                      {t('members.import.check.look_again', { defaultValue: 'Look at it again' })}
                    </Button>
                  </Flex>
                )}
              </Flex>
            )
          })}
        </Stack>
      </Stack>
    </Card.Body>
  )
}
