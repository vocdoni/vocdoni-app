import { Box, Button, Card, Link, Stack, Table, Text } from '@chakra-ui/react'
import { RoutedPaginationProvider } from '@vocdoni/react-components'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { generatePath, Link as RouterLink, Navigate, useLocation } from 'react-router'
import RoutedPaginatedTableFooter from '~components/Pagination/PaginatedTableFooter'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { useTableAsCards } from '~components/ui/useTableAsCards'
import { Routes } from '~routes'
import { type ReviewQueueItem, useReviewQueue } from '~src/queries/member-imports'
import { MEMBERS_PAGE_SIZE, useUrlPagination } from '~src/queries/members'
import type { PaginationResponse } from '~src/queries/pagination'
import { CheckIcon } from '~theme/icons'
import { membersImportPath, membersListPath } from '../membersHandoff'
import { memberAlias } from './memberAlias'
import { MembersLoading } from './MembersShared'
import { useImportId } from './membersNavigation'
import { ReviewSheet } from './ReviewSheet'
import { REVIEW_RETENTION_DAYS } from '../reviewRetention'
import { useReviewImportDate, useReviewReason } from './reviewReason'
import { ViewHeader } from './ViewHeader'

const NO_PAGINATION: PaginationResponse['pagination'] = {
  totalItems: 0,
  currentPage: 0,
  lastPage: 0,
  previousPage: null,
  nextPage: null,
}

// The import a queued member came from, else its file, else its position. The row is left out: the backend
// numbers the members it was sent, not the file's rows.
const useSourceText = () => {
  const { t } = useTranslation()
  const importDate = useReviewImportDate()
  return (item: ReviewQueueItem) => {
    if (item.source.importId) {
      return (
        <Link asChild variant='row-action'>
          <RouterLink to={membersImportPath(item.source.importId)}>
            {t('members.review.source_import', { defaultValue: 'Import of {{date}}', date: importDate(item) })}
          </RouterLink>
        </Link>
      )
    }
    return (
      item.source.name ||
      t('members.review.source_position', {
        defaultValue: 'Member {{position}} of the import',
        position: item.source.row,
      })
    )
  }
}

// The rows the import kept for a look, oldest first. Each opens its comparison in a sheet; the rows stay until
// they are answered or dropped.
export const ReviewQueue = () => {
  const { t } = useTranslation()
  const { page, limit } = useUrlPagination(MEMBERS_PAGE_SIZE)
  // `?import=` narrows the queue to the rows one import left in it
  const importId = useImportId()
  const { data, isLoading, error } = useReviewQueue({ importId: importId ?? undefined, page, limit })
  const { search } = useLocation()
  const reasonText = useReviewReason()
  const sourceText = useSourceText()
  const isCards = useTableAsCards()
  const [openId, setOpenId] = useState<string | null>(null)
  // Answered rows leave the table at once, before the refetch drops them. The ref is what advance reads, so
  // answers that resolve before a re-render still see each other.
  const [answeredIds, setAnsweredIds] = useState<ReadonlySet<string>>(() => new Set())
  const answeredRef = useRef(answeredIds)
  // The Review buttons by row, so a closed sheet returns focus to the row it was opened from
  const reviewButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocus = useRef<HTMLButtonElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const items = data?.items ?? []
  // advance reads the latest rows, so a refetch that lands while an answer is pending is seen
  const itemsRef = useRef(items)
  itemsRef.current = items
  const openIdRef = useRef(openId)
  openIdRef.current = openId
  // Set when the user closes the sheet, cleared when one opens: an answer that lands after that opens no next sheet
  const sheetClosed = useRef(false)
  const visibleItems = items.filter((item) => !answeredIds.has(item.id))
  const pagination = data?.pagination ?? NO_PAGINATION
  // Answered rows stay on the server's total until the refetch drops them; the view shows what is left
  const remaining = pagination.totalItems - answeredIds.size
  const openItem = visibleItems.find((item) => item.id === openId)

  // Forget an answered row once the queue no longer lists it
  useEffect(() => {
    if (!data) return
    const listed = new Set(data.items.map((item) => item.id))
    const kept = new Set([...answeredRef.current].filter((id) => listed.has(id)))
    if (kept.size === answeredRef.current.size) return
    answeredRef.current = kept
    setAnsweredIds(kept)
  }, [data])

  // The next row still shown takes the sheet once one is answered, the one before it when the answered row was
  // the last. A refetch may have dropped the answered row already: the first row still shown then takes it. With none
  // left, focus goes to the heading instead of the row just answered.
  const advance = (answeredId: string) => {
    const shown = itemsRef.current.filter((item) => !answeredRef.current.has(item.id))
    const index = shown.findIndex((item) => item.id === answeredId)
    const rest = shown.filter((item) => item.id !== answeredId)
    answeredRef.current = new Set(answeredRef.current).add(answeredId)
    setAnsweredIds(answeredRef.current)
    // A sheet the user closed stays closed, and another row's open sheet is not replaced. A row a refetch dropped
    // closes its own sheet without the user, so the next row still opens then
    if (sheetClosed.current || (openIdRef.current && openIdRef.current !== answeredId)) return
    const next = rest[Math.max(0, Math.min(index, rest.length - 1))]
    if (next) {
      openSheet(next.id)
    } else {
      returnFocus.current = null
      setOpenId(null)
    }
  }

  const openSheet = (id: string | null) => {
    setOpenId(id)
    if (id) {
      sheetClosed.current = false
      returnFocus.current = reviewButtons.current.get(id) ?? null
    }
  }

  const closeSheet = () => {
    sheetClosed.current = true
    openSheet(null)
  }

  // A closed sheet returns focus to the row it came from, or to the heading once that row is gone
  const finalFocusEl = () => (returnFocus.current?.isConnected ? returnFocus.current : headingRef.current)

  // The last page emptied by answers: the queue reads from its new last page, with the same page size.
  if (!isLoading && !error && items.length === 0 && pagination.totalItems > 0 && page > pagination.lastPage) {
    return (
      <Navigate
        replace
        to={{
          pathname: generatePath(Routes.dashboard.memberbase.members, { page: String(pagination.lastPage) }),
          search,
        }}
      />
    )
  }

  const reviewButton = (item: ReviewQueueItem) => {
    const name = memberAlias(item.member)
    return (
      <Button
        size='sm'
        variant='outline'
        aria-label={t('members.review.review_named', { defaultValue: 'Review {{name}}', name })}
        ref={(element) => {
          if (element) reviewButtons.current.set(item.id, element)
          else reviewButtons.current.delete(item.id)
        }}
        onClick={() => openSheet(item.id)}
      >
        {t('members.review.review', { defaultValue: 'Review' })}
      </Button>
    )
  }

  const countText = t('members.review.count', {
    defaultValue: '{{count, number}} member',
    defaultValue_other: '{{count, number}} members',
    count: remaining,
  })
  // The rows shown on this page, numbered from the page's first row; answered rows are not shown, and no
  // range is printed when none is left on the page
  const from = (page - 1) * limit + 1
  const rangeText =
    visibleItems.length > 0
      ? t('members.review.range', {
          defaultValue: '{{from, number}}–{{to, number}} of {{count, number}}',
          from,
          to: from + visibleItems.length - 1,
          count: remaining,
        })
      : undefined

  return (
    <RoutedPaginationProvider path={Routes.dashboard.memberbase.members} pagination={pagination}>
      <ViewHeader
        headingRef={headingRef}
        count={
          !isLoading &&
          !error && (
            <Text textStyle='body-sm' color='fg.subtle'>
              {countText}
            </Text>
          )
        }
      >
        {remaining > 0 && (
          <Text textStyle='body-sm' color='fg.subtle'>
            {t('members.review.intro', {
              defaultValue:
                'None of these changes your list until you say what to do. Rows you leave unreviewed are dropped {{days}} days after their import.',
              days: REVIEW_RETENTION_DAYS,
            })}
          </Text>
        )}
      </ViewHeader>
      <ListStateAlert
        show={!!error && !isLoading}
        title={t('members.review.load_error', { defaultValue: 'Unable to load the members to review' })}
        error={error}
      />
      <Card.Root variant='frame'>
        {isLoading ? (
          <MembersLoading />
        ) : error ? null : remaining === 0 ? (
          <Card.Body px='6'>
            <EmptyState
              size='lg'
              icon={CheckIcon}
              title={t('members.review.empty', { defaultValue: 'Nothing left to review' })}
              description={t('members.review.empty_description', {
                defaultValue: 'Every member of your imports has been reviewed.',
              })}
            >
              <Link asChild variant='row-action'>
                <RouterLink to={membersListPath}>
                  {t('members.review.back_to_all', { defaultValue: 'Back to “All members”' })}
                </RouterLink>
              </Link>
            </EmptyState>
          </Card.Body>
        ) : isCards ? (
          <Box p='4'>
            <Stack gap='3'>
              {visibleItems.map((item) => (
                <Card.Root
                  key={item.id}
                  variant='list-item'
                  className='ph-no-capture'
                  data-current={openId === item.id || undefined}
                >
                  <Card.Header>
                    <Text textStyle='body-strong' lineClamp={2}>
                      {memberAlias(item.member)}
                    </Text>
                    {item.member.memberNumber && <Text textStyle='figure'>{item.member.memberNumber}</Text>}
                  </Card.Header>
                  <Card.Body>
                    <Text textStyle='body-sm' color='fg.muted'>
                      {reasonText(item)}
                    </Text>
                    <Text textStyle='body-sm' color='fg.subtle' truncate>
                      {sourceText(item)}
                    </Text>
                  </Card.Body>
                  <Card.Footer px='0' pb='0'>
                    {reviewButton(item)}
                  </Card.Footer>
                </Card.Root>
              ))}
            </Stack>
            <Box pt='4'>
              <RoutedPaginatedTableFooter rowsPerPage={false} summary={rangeText} />
            </Box>
          </Box>
        ) : (
          <Table.ScrollArea>
            <Table.Root variant='outline' rowStates className='ph-no-capture'>
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t('members.table.number_column', { defaultValue: 'No.' })}</Table.ColumnHeader>
                  <Table.ColumnHeader>
                    {t('members.import.check.col_full_name', { defaultValue: 'Name and surname' })}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader>
                    {t('members.review.column_check', { defaultValue: 'What to check' })}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader>
                    {t('members.review.column_source', { defaultValue: 'Source' })}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader width='table.action' />
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {visibleItems.map((item) => (
                  <Table.Row key={item.id} data-current={openId === item.id || undefined}>
                    <Table.Cell>
                      <Text textStyle='figure' color='fg.muted'>
                        {item.member.memberNumber}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Text textStyle='body-strong' maxW='56' truncate>
                        {memberAlias(item.member)}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Text textStyle='body-sm' color='fg.muted' whiteSpace='normal'>
                        {reasonText(item)}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Text textStyle='body-sm' color='fg.subtle' maxW='56' truncate>
                        {sourceText(item)}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>{reviewButton(item)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
              <Table.Caption>
                <RoutedPaginatedTableFooter rowsPerPage={false} summary={rangeText} />
              </Table.Caption>
            </Table.Root>
          </Table.ScrollArea>
        )}
      </Card.Root>
      <ReviewSheet item={openItem} onClose={closeSheet} onAnswered={advance} finalFocusEl={finalFocusEl} />
    </RoutedPaginationProvider>
  )
}
