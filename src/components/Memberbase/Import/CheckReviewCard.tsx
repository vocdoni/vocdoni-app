import { Button, Card, Field, Flex, Grid, Icon, Input, Stack, Text } from '@chakra-ui/react'
import { type KeyboardEvent, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MemberMatchReason } from '~queries/member-imports'
import { InfoIcon, WarningIcon } from '~theme/icons'
import { type MemberFieldId, useMemberFields } from '../fields'
import type { DroppableField, ProblemKind, ReviewRow } from './checkPlan'
import type { DuplicateGroup, MemberRecord } from './detectIssues'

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
        defaultValue: 'This mobile isn’t valid. Use digits, with the country code (+34…) if it’s from abroad.',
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
        defaultValue: 'Another row of the file is the same member.',
      }),
      censusConflict: t('members.import.check.reason_census', {
        defaultValue: 'Importing it would add a second entry for someone already in a census.',
      }),
    } satisfies Record<MemberMatchReason, string>,
    reasonUnknown: t('members.import.check.reason_unknown', { defaultValue: 'Needs a check in Members.' }),
    without: {
      email: t('members.import.check.without_email', { defaultValue: 'Import it without email' }),
      phone: t('members.import.check.without_phone', { defaultValue: 'Import it without mobile' }),
      birthDate: t('members.import.check.without_birth_date', { defaultValue: 'Import it without birth date' }),
    } satisfies Record<DroppableField, string>,
  }
}

export type InputRef = (element: HTMLInputElement | null) => void

export type CheckReviewCardProps = {
  item: ReviewRow
  /** The row number in the admin's spreadsheet */
  rowNumber: number
  record: MemberRecord
  /** The file's duplicate group the row is in, if any */
  group?: DuplicateGroup
  /** The row the duplicate group keeps, if it has one */
  keptRow?: number
  inputRef: (row: number, field: MemberFieldId) => InputRef
  onFix: (row: number, field: MemberFieldId, value: string) => void
  onWithout: (row: number, field: DroppableField) => void
  onKeep: (groupId: string, row: number | null) => void
  onOut: (row: number, out: boolean) => void
  onRestore: (row: number) => void
  /** Enter saved a fix: focus moves to the next card */
  onNext: (row: number) => void
}

type FixInputProps = {
  field: MemberFieldId
  label: string
  value: string
  inputRef: InputRef
  onSave: (value: string, moveOn: boolean) => void
}

/** The inline fix of one value: Enter saves it and moves on, "Save the fix" saves it and stays */
const FixInput = ({ field, label, value, inputRef, onSave }: FixInputProps) => {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value)

  return (
    <Field.Root>
      <Field.Label>{label}</Field.Label>
      <Flex gap='2' wrap='wrap'>
        <Input
          ref={inputRef}
          size='sm'
          flex='1'
          minW='0'
          // A password is never shown, not even from the organizer's own file
          type={field === 'password' ? 'password' : 'text'}
          autoComplete={field === 'password' ? 'new-password' : 'off'}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            onSave(draft, true)
          }}
        />
        <Button type='button' size='sm' variant='outline' onClick={() => onSave(draft, false)}>
          {t('members.import.check.save_fix', { defaultValue: 'Save the fix' })}
        </Button>
      </Flex>
    </Field.Root>
  )
}

/** A row the check keeps for the admin: a fix row with its inline fixes, or a row queued for Members */
export const CheckReviewCard = ({
  item,
  rowNumber,
  record,
  group,
  keptRow,
  inputRef,
  onFix,
  onWithout,
  onKeep,
  onOut,
  onRestore,
  onNext,
}: CheckReviewCardProps) => {
  const { t } = useTranslation()
  const texts = useCheckTexts()
  const fields = useMemberFields()
  const nameId = useId()
  const { row, out } = item
  const name = [record.name, record.surname].filter(Boolean).join(' ')
  const labelOf = (field: MemberFieldId) => fields.find((entry) => entry.id === field)?.label ?? field

  const save = (field: MemberFieldId, value: string, moveOn: boolean) => {
    if (value.trim() !== (record[field] ?? '').trim()) onFix(row, field, value.trim())
    if (moveOn) onNext(row)
  }

  return (
    <Card.Body role='group' aria-labelledby={nameId}>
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
              {t('members.import.check.member_number', {
                number: record.memberNumber,
                defaultValue: 'No. {{number}}',
              })}
            </Text>
          )}
        </Stack>

        <Stack gap='3' minW='0'>
          {item.kind === 'fix' ? (
            item.problems.map((problem) => {
              const field = PROBLEM_FIELD[problem]
              return (
                <Stack key={problem} gap='2'>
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
                  {field && !out && (
                    <FixInput
                      key={`${field}:${record[field] ?? ''}`}
                      field={field}
                      label={labelOf(field)}
                      value={record[field] ?? ''}
                      inputRef={inputRef(row, field)}
                      onSave={(value, moveOn) => save(field, value, moveOn)}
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
                    defaultValue: 'You will answer this in Members, after the import.',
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
                  <Button key={problem} type='button' size='sm' variant='outline' onClick={() => onWithout(row, field)}>
                    {texts.without[field]}
                  </Button>
                ) : null
              })}
            {group && keptRow !== row && (
              <Button type='button' size='sm' variant='outline' onClick={() => onKeep(group.id, row)}>
                {t('members.import.check.keep_this', { defaultValue: 'Keep this one' })}
              </Button>
            )}
            <Button type='button' size='sm' variant='outline' onClick={() => onOut(row, true)}>
              {t('members.import.check.dont_import', { defaultValue: 'Don’t import it' })}
            </Button>
          </Stack>
        )}
      </Grid>
    </Card.Body>
  )
}
