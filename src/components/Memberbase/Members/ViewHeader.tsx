import { Button, Flex, Heading, Icon, Text, chakra } from '@chakra-ui/react'
import { type ReactNode, type Ref, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router'
import { useImportRecord } from '~src/queries/member-imports'
import { useAllGroups } from '~src/queries/groups'
import { useLabels } from '~src/queries/labels'
import { ForwardIcon } from '~theme/icons'
import { MemberbaseTabsContext } from '..'
import { CensusVotesPopover } from './CensusVotesPopover'
import { conditionLabel } from './conditionLabels'
import { useCensusParam, useGoToFirstPage, useImportId, useMemberFilters, useReviewView } from './membersNavigation'
import { useNavigateToVote } from './useNavigateToVote'

type ViewHeaderProps = {
  // The count, shown in one row with the votes chip beside it
  count?: ReactNode
  // In all members, the sort line
  children: ReactNode
  // Focus goes here when a view closes its sheet and has nothing left to return to
  headingRef?: Ref<HTMLHeadingElement>
}

// The title of the list on screen (the census, else all members) with its count and the vote it leads to.
export const ViewHeader = ({ count, children, headingRef }: ViewHeaderProps) => {
  const { t, i18n } = useTranslation()
  const { censusId } = useCensusParam()
  const { data: groups } = useAllGroups()
  const { data: labelsData } = useLabels()
  const { labels, conditions, isFiltered } = useMemberFilters()
  const isReview = useReviewView()
  const importId = useImportId()
  const { data: importRecord } = useImportRecord(importId)
  const goToFirstPage = useGoToFirstPage()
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
  // ph-no-capture: the file name can be personal
  const importFile = importRecord?.source?.name
  // An import that added nobody has no member to list under its title, so the title says so
  const importTitle =
    importRecord?.added === 0 ? (
      importFile ? (
        <chakra.span className='ph-no-capture'>
          {t('members.review.import_title_none_file', { defaultValue: '{{file}} added no members', file: importFile })}
        </chakra.span>
      ) : (
        t('members.review.import_title_none', { defaultValue: 'This import added no members' })
      )
    ) : importFile ? (
      <chakra.span className='ph-no-capture'>
        {t('members.review.added_by', { defaultValue: 'Added by {{file}}', file: importFile })}
      </chakra.span>
    ) : (
      t('members.review.import_title', { defaultValue: 'Members added by an import' })
    )

  return (
    <Flex
      direction={{ base: 'column', md: 'row' }}
      justify='space-between'
      align={{ base: 'flex-start', md: 'flex-end' }}
      gap='4'
      mb='3.5'
    >
      <Flex direction='column' gap='1'>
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
        {(count || votesChip) && (
          <Flex align='center' gap='3' flexWrap='wrap'>
            {count}
            {votesChip}
          </Flex>
        )}
        {children}
        {importId && (
          <Button
            variant='text-action'
            alignSelf='flex-start'
            onClick={() => goToFirstPage((params) => params.delete('import'))}
          >
            {t('members.review.show_all', { defaultValue: 'Show all members' })}
          </Button>
        )}
      </Flex>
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
