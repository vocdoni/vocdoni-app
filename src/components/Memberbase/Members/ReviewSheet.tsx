import {
  Button,
  Card,
  Flex,
  Heading,
  RadioCard,
  Separator,
  Stack,
  Table,
  Text,
  VisuallyHidden,
  chakra,
} from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { useToast } from '~components/Toast'
import { ChoiceButton } from '~components/ui/ChoiceButton'
import { SidePanel } from '~components/ui/SidePanel'
import {
  MAX_REVIEW_CANDIDATES,
  type ReviewQueueItem,
  type ReviewResolution,
  useDropReviewItems,
  useResolveReviewItem,
} from '~src/queries/member-imports'
import { type Member, useInvalidateMembers } from '~src/queries/members'
import { censusWriteErrorMessage } from '../censusErrors'
import { importInProgressMessage } from '../importErrors'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'
import { memberAlias } from './memberAlias'
import { useReviewImportDate, useReviewKicker, useReviewQuestion } from './reviewReason'

const foldCase = (value: string | undefined) => (value ?? '').trim().toLowerCase()
const foldAccents = (value: string | undefined) =>
  foldCase((value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, ''))

const sameValue = (a: string | undefined, b: string | undefined, accents: boolean) =>
  accents ? foldCase(a) === foldCase(b) : foldAccents(a) === foldAccents(b)

const fullName = (member: Member) => [member.name, member.surname].filter(Boolean).join(' ')

// One row of the comparison: what each side holds, and what an empty side shows instead
type ComparedRow = {
  key: string
  label: string
  note?: string
  listed?: string
  filed?: string
  empty: string
  // Phones are stored hashed: the cells say only that there is one
  hidden?: boolean
  same: boolean
}

type ReviewSheetProps = {
  // The item on screen; undefined while the sheet is closed
  item: ReviewQueueItem | undefined
  onClose: () => void
  // The item is answered or dropped: the queue moves on to the next one
  onAnswered: (itemId: string) => void
  // Where focus goes back when the sheet closes
  finalFocusEl?: () => HTMLElement | null
}

// The value as the sheet may print it. A phone is only shown as there or not: stored phones are hashed.
const CompareValue = ({
  value,
  empty,
  differs,
  hidden = false,
}: {
  value?: string
  empty: string
  differs: boolean
  hidden?: boolean
}) => {
  const { t } = useTranslation()
  if (!value) {
    return (
      <Text textStyle='body-sm' color='fg.subtle'>
        {empty}
      </Text>
    )
  }
  return hidden ? (
    <Text textStyle='body-sm' color='fg.muted'>
      {t('members.review.on_file', { defaultValue: 'On file' })}
    </Text>
  ) : (
    // Long values (an email) break anywhere: a nowrap cell would keep the table wider than the panel
    <Text textStyle={differs ? 'body-strong' : 'body-sm'} overflowWrap='anywhere' title={value}>
      {value}
    </Text>
  )
}

// The file's member against the one of the list it may be, with the answers. Compare only: nothing is written
// until one of the answers is chosen.
export const ReviewSheet = ({ item, onClose, onAnswered, finalFocusEl }: ReviewSheetProps) => {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const kickerText = useReviewKicker()
  const questionText = useReviewQuestion()
  const importDate = useReviewImportDate()
  const showWriteError = useCensusWriteErrorToast()
  const invalidateMembers = useInvalidateMembers()
  const resolve = useResolveReviewItem()
  const drop = useDropReviewItems()
  const [pick, setPick] = useState<{ itemId: string; memberId: string }>()
  const candidates = item?.candidates ?? []
  const moreCandidates = Math.max(0, (item?.candidateCount ?? 0) - MAX_REVIEW_CANDIDATES)
  const pickedId = pick?.itemId === item?.id ? pick?.memberId : undefined
  const candidate = candidates.find((member) => member.id === pickedId) ?? candidates[0]
  // An empty field of the file keeps the list's value, so the name the row ends with is the merge of both
  const resultingName =
    item && candidate
      ? [item.member.name || candidate.name, item.member.surname || candidate.surname].filter(Boolean).join(' ')
      : ''
  // The name the member gets on "Yes" when it differs from the list's
  const renamedTo =
    item && candidate && !sameValue(fullName(candidate), resultingName, false) ? resultingName : undefined
  const createTitle =
    item?.reason === 'duplicateInFile' && !candidate
      ? t('members.review.answer_add', { defaultValue: 'Yes, add it as a new member' })
      : t('members.review.answer_new', { defaultValue: 'No, they are two different members' })
  // What "Yes" does: the file's values replace theirs, and the password is kept when the row has one
  const sameHint = (row: ReviewQueueItem, newName: string | undefined) => {
    if (newName) {
      return row.member.hasPassword
        ? t('members.review.answer_same_renamed_password', {
            file: newName,
            defaultValue:
              'The member is renamed {{file}}. The file’s values replace the current ones, except the password, which is kept. Empty cells erase nothing.',
          })
        : t('members.review.answer_same_renamed', {
            file: newName,
            defaultValue:
              'The member is renamed {{file}} and gets the details from the file. Empty cells erase nothing.',
          })
    }
    return row.member.hasPassword
      ? t('members.review.answer_same_hint_password', {
          defaultValue:
            'The file’s values replace theirs, except the password: theirs is kept. Empty cells erase nothing.',
        })
      : t('members.review.answer_same_hint', {
          defaultValue: 'The file’s values replace theirs. Empty cells erase nothing.',
        })
  }
  // Where the row came from: its import and file, then its number in the file
  const sourceText = (row: ReviewQueueItem) => {
    const base = row.source.importId
      ? row.source.name
        ? t('members.review.sheet_source', {
            date: importDate(row),
            file: row.source.name,
            defaultValue: 'Import of {{date}} ({{file}})',
          })
        : t('members.review.sheet_source_no_file', { date: importDate(row), defaultValue: 'Import of {{date}}' })
      : row.source.name ||
        t('members.review.source_position', {
          defaultValue: 'Member {{position}} of the import',
          position: row.source.row,
        })
    return row.member.memberNumber
      ? `${base}${t('members.review.sheet_source_number', { number: row.member.memberNumber, defaultValue: ', no. {{number}}' })}`
      : base
  }
  // The birth date as the locale prints it when it is a date, as typed otherwise. The year keeps its four digits:
  // a two-digit one is ambiguous for a birth date.
  const birthDate = (value?: string) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    const date = new Date(value)
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat(i18n.resolvedLanguage, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(date)
  }
  const comparedRows = (listed: Member, filed: Member): ComparedRow[] => {
    const none = t('members.review.none', { defaultValue: 'None' })
    const rows: ComparedRow[] = [
      {
        key: 'name',
        label: t('members.import.check.col_full_name', { defaultValue: 'Name and surname' }),
        listed: fullName(listed),
        filed: fullName(filed),
        empty: none,
        same: sameValue(fullName(listed), fullName(filed), false),
      },
      {
        key: 'memberNumber',
        label: t('members.fields.member_number', { defaultValue: 'Member number' }),
        listed: listed.memberNumber,
        filed: filed.memberNumber,
        empty: none,
        same: sameValue(listed.memberNumber, filed.memberNumber, true),
      },
    ]
    if (listed.nationalId || filed.nationalId) {
      rows.push({
        key: 'nationalId',
        label: t('members.fields.national_id', { defaultValue: 'National ID' }),
        listed: listed.nationalId,
        filed: filed.nationalId,
        empty: none,
        same: sameValue(listed.nationalId, filed.nationalId, true),
      })
    }
    rows.push(
      {
        key: 'email',
        label: t('members.fields.email', { defaultValue: 'Email' }),
        listed: listed.email,
        filed: filed.email,
        empty: t('members.import.check.no_email', { defaultValue: 'No email' }),
        same: sameValue(listed.email, filed.email, true),
      },
      {
        key: 'phone',
        label: t('members.fields.phone', { defaultValue: 'Phone' }),
        note: t('members.review.not_compared', { defaultValue: 'Can’t be compared' }),
        listed: listed.phone,
        filed: filed.phone,
        empty: t('members.import.check.no_mobile', { defaultValue: 'No mobile' }),
        hidden: true,
        same: true,
      },
      {
        key: 'birthDate',
        label: t('members.fields.birth_date', { defaultValue: 'Birth date' }),
        listed: birthDate(listed.birthDate),
        filed: birthDate(filed.birthDate),
        empty: t('members.import.check.no_birth_date', { defaultValue: 'No birth date' }),
        same: sameValue(listed.birthDate, filed.birthDate, true),
      }
    )
    return rows
  }
  const pending = resolve.isPending ? resolve.variables?.resolution.action : undefined
  const busy = resolve.isPending || drop.isPending
  const questionRef = useRef<HTMLHeadingElement>(null)
  const itemId = item?.id
  const shownItemId = useRef<string | undefined>(undefined)
  // Answering removes the focused button, so focus moves to the question. The first item keeps focus where it was.
  useEffect(() => {
    if (shownItemId.current && itemId && itemId !== shownItemId.current) questionRef.current?.focus()
    shownItemId.current = itemId
  }, [itemId])

  const answerNotSaved = t('members.review.answer_not_saved', { defaultValue: 'Your answer was not saved.' })
  // Why the server refused the answer, when the sheet can say it. Others get the generic message.
  const refusalMessage = (error: Error): string | undefined => {
    switch (apiErrorDetails(error)?.code) {
      case ErrorCode.MembersLimitReached:
        return t('members.review.error_members_limit', {
          defaultValue: 'Your organization has reached its member limit, so this member cannot be added.',
        })
      case ErrorCode.DuplicateConflict:
        return t('members.review.error_duplicate', {
          defaultValue: 'This member is already in your list. Answer “Yes, it’s the same member” instead.',
        })
      case ErrorCode.UpdateWouldCreateDuplicates:
        return t('members.review.error_would_duplicate', {
          defaultValue:
            'Another member of a census would end up with the same sign-in details. Change one of them, then answer again.',
        })
      case ErrorCode.ImportInProgress:
        return importInProgressMessage(t)
      case ErrorCode.PublishInProgress:
        return t('members.review.error_publishing', {
          defaultValue: 'A vote this member would join is being published right now. Wait a moment, then answer again.',
        })
    }
    return undefined
  }
  const onFailure = (error: Error) => {
    // A growth that is due (402) comes with the census writes' payment copy and buy action
    if (censusWriteErrorMessage(t, error)) {
      showWriteError(error, answerNotSaved)
      return
    }
    const reason = refusalMessage(error)
    toast({
      title: reason
        ? answerNotSaved
        : t('members.review.answer_error', { defaultValue: 'Could not save your answer. Try again.' }),
      description: reason,
      type: 'error',
      duration: 3000,
      isClosable: true,
    })
  }
  // Another session answered the item first: the sheet closes, and the queue is read again.
  const onGone = (error: Error) => {
    if (apiErrorDetails(error)?.code !== ErrorCode.ReviewItemNotFound) {
      onFailure(error)
      return
    }
    toast({
      title: t('members.review.already_answered', { defaultValue: 'Someone already answered this one.' }),
      type: 'info',
      duration: 3000,
      isClosable: true,
    })
    onClose()
    void invalidateMembers()
  }

  const answer = (resolution: ReviewResolution) => {
    if (!item) return
    resolve.mutate(
      { itemId: item.id, resolution },
      {
        onSuccess: (result) => {
          // The server has resolved the item already, so the queue moves on even when some of it was not saved
          const message =
            resolution.action === 'create'
              ? t('members.review.added_as_new', { defaultValue: 'The member was added as a new member.' })
              : t('members.review.updated_from_file', { defaultValue: 'The member was updated from the file.' })
          const errors = result.errors ?? []
          if (errors.length) console.error('Some censuses were not updated with the answer:', errors)
          toast(
            errors.length
              ? {
                  title: message,
                  description: t('members.review.resolve_partial', {
                    defaultValue: 'Some censuses could not be updated with this member. Check your censuses.',
                  }),
                  type: 'warning',
                  duration: null,
                  isClosable: true,
                }
              : { title: message, type: 'success', duration: 3000, isClosable: true }
          )
          onAnswered(item.id)
        },
        onError: onGone,
      }
    )
  }

  const dropItem = () => {
    if (!item) return
    drop.mutate(
      { ids: [item.id] },
      {
        onSuccess: () => {
          toast({
            title: t('members.review.not_imported', { defaultValue: 'The row will not be imported.' }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          onAnswered(item.id)
        },
        onError: onGone,
      }
    )
  }

  return (
    <SidePanel
      open={!!item}
      onOpenChange={({ open }) => !open && onClose()}
      finalFocusEl={finalFocusEl}
      title={item ? <chakra.span className='ph-no-capture'>{memberAlias(item.member)}</chakra.span> : ''}
      description={item && <chakra.span className='ph-no-capture'>{sourceText(item)}</chakra.span>}
    >
      {item && (
        <Stack gap='4'>
          <Text textStyle='eyebrow' color='fg.subtle'>
            {kickerText(item.reason)}
          </Text>
          <Heading as='h3' ref={questionRef} tabIndex={-1} textStyle='section-title'>
            <chakra.span className='ph-no-capture'>{questionText(item, candidate)}</chakra.span>
          </Heading>
          {candidates.length > 1 && (
            <RadioCard.Root
              size='sm'
              orientation='vertical'
              value={candidate?.id}
              onValueChange={({ value }) => value && setPick({ itemId: item.id, memberId: value })}
            >
              <RadioCard.Label>
                {t('members.review.which_candidate', { defaultValue: 'Which member of your list?' })}
              </RadioCard.Label>
              <Stack gap='2'>
                {candidates.map(
                  (member) =>
                    member.id && (
                      <RadioCard.Item key={member.id} value={member.id}>
                        <RadioCard.ItemHiddenInput />
                        <RadioCard.ItemControl>
                          <RadioCard.ItemIndicator />
                          <RadioCard.ItemContent className='ph-no-capture'>
                            <RadioCard.ItemText>{memberAlias(member)}</RadioCard.ItemText>
                            <RadioCard.ItemDescription>
                              {[member.memberNumber, member.email].filter(Boolean).join(' · ')}
                            </RadioCard.ItemDescription>
                          </RadioCard.ItemContent>
                        </RadioCard.ItemControl>
                      </RadioCard.Item>
                    )
                )}
              </Stack>
            </RadioCard.Root>
          )}
          {moreCandidates > 0 && (
            <Text textStyle='caption' color='fg.subtle'>
              {t('members.review.more_candidates', {
                defaultValue: 'And {{count}} more member matches. It is not listed here.',
                defaultValue_other: 'And {{count}} more members match. They are not listed here.',
                count: moreCandidates,
              })}
            </Text>
          )}
          {candidate ? (
            <Card.Root variant='frame'>
              {/* ph-no-capture: the cells are the members' own data */}
              <Table.Root variant='outline' size='sm' className='ph-no-capture'>
                <VisuallyHidden as='caption'>
                  {t('members.review.compare', { defaultValue: 'Compared fields' })}
                </VisuallyHidden>
                <Table.Header>
                  <Table.Row>
                    <Table.ColumnHeader />
                    <Table.ColumnHeader>
                      {t('members.review.in_list', { defaultValue: 'In your list' })}
                    </Table.ColumnHeader>
                    <Table.ColumnHeader>
                      {t('members.review.in_file', { defaultValue: 'In the file' })}
                    </Table.ColumnHeader>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {comparedRows(candidate, item.member).map((row) => (
                    <Table.Row key={row.key}>
                      <Table.Cell as='th' scope='row'>
                        <Text textStyle='caption' color='fg.subtle'>
                          {row.label}
                        </Text>
                        {row.note && (
                          <Text textStyle='caption' color='fg.subtle'>
                            {row.note}
                          </Text>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        <CompareValue value={row.listed} empty={row.empty} differs={!row.same} hidden={row.hidden} />
                      </Table.Cell>
                      <Table.Cell>
                        <CompareValue value={row.filed} empty={row.empty} differs={!row.same} hidden={row.hidden} />
                        {!row.same && (
                          <VisuallyHidden>
                            {t('members.review.differs', { defaultValue: '(different)' })}
                          </VisuallyHidden>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            </Card.Root>
          ) : (
            item.reason !== 'duplicateInFile' && (
              <Text textStyle='body-sm' color='fg.muted'>
                {t('members.review.no_candidate', { defaultValue: 'No member of your list matches this one.' })}
              </Text>
            )
          )}
          <Stack gap='3'>
            {candidate?.id && (
              <ChoiceButton
                title={t('members.review.answer_same', { defaultValue: 'Yes, it’s the same member' })}
                description={<chakra.span className='ph-no-capture'>{sameHint(item, renamedTo)}</chakra.span>}
                loading={pending === 'update'}
                disabled={busy}
                onClick={() => answer({ action: 'update', memberId: candidate.id })}
              />
            )}
            <ChoiceButton
              title={createTitle}
              description={
                <chakra.span className='ph-no-capture'>
                  {t('members.review.answer_new_hint', {
                    file: memberAlias(item.member),
                    defaultValue: '{{file}} joins your list as a new member, with the details from the file.',
                  })}
                </chakra.span>
              }
              loading={pending === 'create'}
              disabled={busy}
              onClick={() => answer({ action: 'create' })}
            />
          </Stack>
          <Separator />
          <Flex gap='3' wrap='wrap'>
            <Button variant='outline' disabled={!item || busy} loading={drop.isPending} onClick={dropItem}>
              {t('members.review.drop', { defaultValue: 'Don’t import it' })}
            </Button>
            <Button variant='ghost' disabled={busy} onClick={onClose}>
              {t('members.review.later', { defaultValue: 'I’ll look later' })}
            </Button>
          </Flex>
        </Stack>
      )}
    </SidePanel>
  )
}
