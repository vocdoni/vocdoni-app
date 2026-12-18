import {
  Box,
  Button,
  Card,
  Flex,
  Heading,
  RadioCard,
  Stack,
  Table,
  Text,
  VisuallyHidden,
  chakra,
} from '@chakra-ui/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { useToast } from '~components/Toast'
import { SidePanel } from '~components/ui/SidePanel'
import {
  type ReviewQueueItem,
  type ReviewResolution,
  useDropReviewItems,
  useResolveReviewItem,
} from '~src/queries/member-imports'
import { useInvalidateMembers } from '~src/queries/members'
import { memberAlias } from './memberAlias'
import { useReviewReason } from './reviewReason'

// The fields compared side by side. Names ignore accents, as the backend matches them. Phone is never printed
// (stored hashed) and never compared: the check cannot compare it before the import.
const COMPARED_FIELDS = [
  { key: 'name', label: 'members.fields.firstname', fallback: 'First name', accents: false },
  { key: 'surname', label: 'members.fields.surname', fallback: 'Last name', accents: false },
  { key: 'memberNumber', label: 'members.fields.member_number', fallback: 'Member number', accents: true },
  { key: 'nationalId', label: 'members.fields.national_id', fallback: 'National ID', accents: true },
  { key: 'email', label: 'members.fields.email', fallback: 'Email', accents: true },
  { key: 'birthDate', label: 'members.fields.birth_date', fallback: 'Birth date', accents: true },
] as const

const foldCase = (value: string | undefined) => (value ?? '').trim().toLowerCase()
const foldAccents = (value: string | undefined) =>
  foldCase((value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, ''))

const sameValue = (a: string | undefined, b: string | undefined, accents: boolean) =>
  accents ? foldCase(a) === foldCase(b) : foldAccents(a) === foldAccents(b)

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
const CompareValue = ({ value, hidden = false }: { value?: string; hidden?: boolean }) => {
  const { t } = useTranslation()
  if (!value) {
    return (
      <Text textStyle='body-sm' color='fg.subtle'>
        {t('members.review.none', { defaultValue: 'None' })}
      </Text>
    )
  }
  return hidden ? (
    <Text textStyle='body-sm' color='fg.muted'>
      {t('members.review.on_file', { defaultValue: 'On file' })}
    </Text>
  ) : (
    <Text textStyle='body-sm' truncate title={value}>
      {value}
    </Text>
  )
}

// The file's member against the one of the list it may be, with the answers. Compare only: nothing is written
// until one of the answers is chosen.
export const ReviewSheet = ({ item, onClose, onAnswered, finalFocusEl }: ReviewSheetProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const reasonText = useReviewReason()
  const invalidateMembers = useInvalidateMembers()
  const resolve = useResolveReviewItem()
  const drop = useDropReviewItems()
  const [pick, setPick] = useState<{ itemId: string; memberId: string }>()
  const candidates = item?.candidates ?? []
  const pickedId = pick?.itemId === item?.id ? pick?.memberId : undefined
  const candidate = candidates.find((member) => member.id === pickedId) ?? candidates[0]
  const pending = resolve.isPending ? resolve.variables?.resolution.action : undefined
  const busy = resolve.isPending || drop.isPending

  const onFailure = () => {
    toast({
      title: t('members.review.answer_error', { defaultValue: 'Could not save your answer. Try again.' }),
      type: 'error',
      duration: 3000,
      isClosable: true,
    })
  }
  // Another session answered the item first: the sheet closes, and the queue is read again.
  const onGone = (error: Error) => {
    if (apiErrorDetails(error)?.code !== ErrorCode.ReviewItemNotFound) {
      onFailure()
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
          toast(
            errors.length
              ? {
                  title: t('members.review.resolve_errors', {
                    defaultValue: '{{message}} Some of it was not saved: {{errors}}',
                    message,
                    errors: errors.join(' '),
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
      description={
        item && (
          <chakra.span className='ph-no-capture'>
            {t('members.review.sheet_source', {
              defaultValue: 'From {{file}}, row {{row}}',
              file: item.source.name,
              row: item.source.row,
            })}
          </chakra.span>
        )
      }
      footer={
        <Flex w='full' justify='space-between' gap='3'>
          <Button variant='outline' disabled={!item || busy} loading={drop.isPending} onClick={dropItem}>
            {t('members.review.drop', { defaultValue: 'Don’t import it' })}
          </Button>
          <Button variant='ghost' onClick={onClose}>
            {t('members.review.later', { defaultValue: 'I’ll look later' })}
          </Button>
        </Flex>
      }
    >
      {item && (
        <Stack gap='4'>
          <Text textStyle='eyebrow' color='fg.subtle'>
            {reasonText(item.reason)}
          </Text>
          <Heading as='h3' textStyle='section-title'>
            {t('members.review.question', { defaultValue: 'Is this the same member?' })}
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
                    <Table.ColumnHeader>
                      <VisuallyHidden>{t('members.review.compared', { defaultValue: 'Compared' })}</VisuallyHidden>
                    </Table.ColumnHeader>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {COMPARED_FIELDS.map(({ key, label, fallback, accents }) => {
                    const listed = candidate[key]
                    const filed = item.member[key]
                    const same = sameValue(listed, filed, accents)
                    return (
                      <Table.Row key={key}>
                        <Table.Cell as='th' scope='row'>
                          <Text textStyle='caption' color='fg.subtle'>
                            {t(label, { defaultValue: fallback })}
                          </Text>
                        </Table.Cell>
                        <Table.Cell>
                          <CompareValue value={listed} />
                        </Table.Cell>
                        <Table.Cell>
                          <CompareValue value={filed} />
                        </Table.Cell>
                        <Table.Cell>
                          <Text textStyle='caption' color={same ? 'fg.subtle' : 'fg.warning'}>
                            {same
                              ? t('members.review.same', { defaultValue: 'Same' })
                              : t('members.review.different', { defaultValue: 'Different' })}
                          </Text>
                        </Table.Cell>
                      </Table.Row>
                    )
                  })}
                  <Table.Row>
                    <Table.Cell as='th' scope='row'>
                      <Text textStyle='caption' color='fg.subtle'>
                        {t('members.fields.phone', { defaultValue: 'Phone' })}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <CompareValue value={candidate.phone} hidden />
                    </Table.Cell>
                    <Table.Cell>
                      <CompareValue value={item.member.phone} hidden />
                    </Table.Cell>
                    <Table.Cell>
                      <Text textStyle='caption' color='fg.subtle'>
                        {t('members.review.not_compared', { defaultValue: 'Can’t be compared' })}
                      </Text>
                    </Table.Cell>
                  </Table.Row>
                </Table.Body>
              </Table.Root>
            </Card.Root>
          ) : (
            <Text textStyle='body-sm' color='fg.muted'>
              {t('members.review.no_candidate', { defaultValue: 'No member of your list matches this one.' })}
            </Text>
          )}
          <Stack gap='3'>
            {candidate?.id && (
              <AnswerOption
                label={t('members.review.answer_same', { defaultValue: 'Yes, it’s the same member' })}
                hint={t('members.review.answer_same_hint', {
                  defaultValue: 'The file’s values replace theirs. Empty cells erase nothing.',
                })}
                loading={pending === 'update'}
                disabled={busy}
                onClick={() => answer({ action: 'update', memberId: candidate.id })}
              />
            )}
            <AnswerOption
              label={t('members.review.answer_new', { defaultValue: 'No, add them as a new member' })}
              hint={t('members.review.answer_new_hint', {
                defaultValue: 'They join your list as a new member, with the values from the file.',
              })}
              loading={pending === 'create'}
              disabled={busy}
              onClick={() => answer({ action: 'create' })}
            />
          </Stack>
        </Stack>
      )}
    </SidePanel>
  )
}

type AnswerOptionProps = {
  label: string
  hint: string
  loading: boolean
  disabled: boolean
  onClick: () => void
}

// An answer is a button with what it does under it, so the two read the same weight.
const AnswerOption = ({ label, hint, loading, disabled, onClick }: AnswerOptionProps) => {
  const hintId = useId()
  return (
    <Box>
      <Button
        variant='outline'
        multiline
        w='full'
        loading={loading}
        disabled={disabled}
        aria-describedby={hintId}
        onClick={onClick}
      >
        {label}
      </Button>
      <Text id={hintId} textStyle='caption' color='fg.subtle'>
        {hint}
      </Text>
    </Box>
  )
}
