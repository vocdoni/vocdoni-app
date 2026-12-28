import { Button, Flex, Heading, Icon, Link, Text } from '@chakra-ui/react'
import { type ReactNode, type Ref, useId } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink, useOutletContext } from 'react-router'
import { Breadcrumb } from '~components/ui/Breadcrumb'
import { useImportRecord, useReviewQueue } from '~src/queries/member-imports'
import { useAllGroups } from '~src/queries/groups'
import { useLabels } from '~src/queries/labels'
import { ForwardIcon } from '~theme/icons'
import { MemberbaseTabsContext } from '..'
import { formatImportDay } from '../importDate'
import { membersImportReviewPath, membersListPath, membersReviewPath } from '../membersHandoff'
import { CensusVotesPopover } from './CensusVotesPopover'
import { conditionLabel } from './conditionLabels'
import { useCensusParam, useImportId, useMemberFilters, useReviewView } from './membersNavigation'
import { useNavigateToVote } from './useNavigateToVote'

type ViewHeaderProps = {
  // The count, shown in one row with the votes chip beside it
  count?: ReactNode
  // In all members, the sort line
  children: ReactNode
  // Focus goes here when a view closes its sheet and has nothing left to return to
  headingRef?: Ref<HTMLHeadingElement>
  // At the end of the header row: an import's undo
  actions?: ReactNode
}

// The rows of this import still in the review queue, live: the import's own count is a snapshot from when it ran
const ImportReviewLink = ({ importId }: { importId: string }) => {
  const { t } = useTranslation()
  const { data } = useReviewQueue({ importId, page: 1, limit: 1 })
  const count = data?.pagination.totalItems ?? 0
  if (count === 0) return null

  return (
    <Link asChild variant='row-action'>
      <RouterLink to={membersImportReviewPath(importId)}>
        {t('members.import_view.to_review', { defaultValue: '{{count}} to review', count })}
      </RouterLink>
    </Link>
  )
}

// The rail's count is the whole queue, so a queue filtered to an import links back to all of it
const AllReviewLink = () => {
  const { t } = useTranslation()
  return (
    <Link asChild variant='row-action'>
      <RouterLink to={membersReviewPath}>
        {t('members.import_view.review_all', { defaultValue: 'Show all to review' })}
      </RouterLink>
    </Link>
  )
}

// The title of the list on screen (the census, else all members) with its count and the vote it leads to.
export const ViewHeader = ({ count, children, headingRef, actions }: ViewHeaderProps) => {
  const { t, i18n } = useTranslation()
  const { censusId } = useCensusParam()
  const { data: groups } = useAllGroups()
  const { data: labelsData } = useLabels()
  const { labels, conditions, isFiltered } = useMemberFilters()
  const isReview = useReviewView()
  const importId = useImportId()
  const { data: importRecord } = useImportRecord(importId)
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()
  const navigateToVote = useNavigateToVote()
  const census = censusId ? groups?.censuses.find((group) => group.id === censusId) : undefined
  const voteGroupId = censusId ? census?.id : groups?.autoGroup?.id
  // The vote covers the whole census or memberbase, not the rows a filter or search leaves on screen, nor the queue.
  const hideVote = isFiltered || !!debouncedSearch || !!importId || isReview
  // All members filtered by labels or conditions is titled after them, so the title says which members are on screen.
  const filterNames = [
    ...labels
      .map((id) => labelsData?.labels.find((label) => label.id === id)?.name)
      .filter((name): name is string => !!name),
    ...conditions.map((condition) => conditionLabel(t, condition)),
  ]
  // A census with no members cannot be voted on yet: the button stays, disabled, with the reason beside it.
  const isEmptyCensus = !!census && census.membersCount === 0
  const emptyHintId = useId()
  const votesChip = voteGroupId && !hideVote ? <CensusVotesPopover groupId={voteGroupId} /> : null
  // The import's date and time, in the page's language; the record may still be loading
  const importDate = importRecord ? formatImportDay(importRecord.createdAt, i18n.resolvedLanguage) : undefined
  const importTime = importRecord
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, { timeStyle: 'short' }).format(new Date(importRecord.createdAt))
    : undefined
  const importFile = importRecord?.source?.name
  const importTitle = importRecord
    ? t('members.import_view.title', { defaultValue: 'Import of {{date}}', date: importDate })
    : t('members.import_view.title_loading', { defaultValue: 'Import' })
  const reviewLink = importId && (isReview ? <AllReviewLink /> : <ImportReviewLink importId={importId} />)

  return (
    <Flex
      direction={{ base: 'column', md: 'row' }}
      justify='space-between'
      align={{ base: 'flex-start', md: 'flex-end' }}
      gap='4'
      mb='3.5'
    >
      <Flex direction='column' gap='1'>
        {importId && (
          <Breadcrumb
            label={t('navigation.breadcrumb', { defaultValue: 'Breadcrumb' })}
            items={[
              { label: t('memberbase.members.title', { defaultValue: 'All members' }), to: membersListPath },
              { label: importTitle },
            ]}
          />
        )}
        <Heading as='h2' ref={headingRef} tabIndex={-1} textStyle='view-title'>
          {isReview
            ? t('members.review.title', { defaultValue: 'To review' })
            : importId
              ? importTitle
              : (census?.title ??
                (!censusId && filterNames.length
                  ? new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(filterNames)
                  : t('memberbase.members.title', { defaultValue: 'All members' })))}
        </Heading>
        {importRecord && (
          <Flex direction='column'>
            {/* ph-no-capture: the file name can be personal */}
            <Text textStyle='body-sm' color='fg.subtle' className='ph-no-capture'>
              {importFile ? (
                <Trans
                  i18nKey='members.import_view.meta'
                  defaults='<figure>{{file}}</figure> · {{time}}'
                  values={{ file: importFile, time: importTime }}
                  components={{ figure: <Text as='span' textStyle='figure' color='fg' /> }}
                />
              ) : (
                importTime
              )}
            </Text>
            {importRecord.added === 0 && (
              <Text textStyle='body-sm' color='fg.subtle'>
                {t('members.import_view.none_added', { defaultValue: 'This import added no members.' })}
              </Text>
            )}
          </Flex>
        )}
        {(count || reviewLink || votesChip) && (
          <Flex align='center' gap='3' flexWrap='wrap'>
            {count}
            {reviewLink}
            {votesChip}
          </Flex>
        )}
        {children}
      </Flex>
      {actions}
      {voteGroupId && !hideVote && (
        <Flex align='center' gap='3' flexWrap='wrap'>
          {isEmptyCensus && (
            <Text id={emptyHintId} textStyle='caption' color='fg.subtle' maxW='56' textAlign={{ md: 'end' }}>
              {t('members.censuses.create_vote_empty', {
                defaultValue: 'Add members to the census to create a vote.',
              })}
            </Text>
          )}
          <Button
            multiline
            variant={isEmptyCensus ? 'off' : undefined}
            aria-disabled={isEmptyCensus || undefined}
            aria-describedby={isEmptyCensus ? emptyHintId : undefined}
            onClick={isEmptyCensus ? undefined : () => navigateToVote(voteGroupId)}
          >
            {censusId
              ? t('members.censuses.create_vote', { defaultValue: 'Create a vote with this census' })
              : t('members.censuses.create_vote_all', { defaultValue: 'Create a vote with all members' })}
            <Icon as={ForwardIcon} />
          </Button>
        </Flex>
      )}
    </Flex>
  )
}
