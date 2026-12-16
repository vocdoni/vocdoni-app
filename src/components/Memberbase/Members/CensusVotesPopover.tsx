import { Button, Flex, Popover, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ProcessStatus } from '~components/ui/ProcessStatus'
import { useVoteText } from '~i18n/use-vote-text'
import { useCensusVotes } from '~queries/votes'

// The votes that use this group, behind a count. Shown only once the whole list is read, so the count is exact.
export const CensusVotesPopover = ({ groupId }: { groupId: string }) => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  const { rows, complete } = useCensusVotes(groupId)

  if (!complete || !rows.length) return null

  return (
    <Popover.Root positioning={{ placement: 'bottom-start' }}>
      <Popover.Trigger asChild>
        <Button variant='ghost' size='sm' alignSelf='flex-start'>
          {t('members.censuses.votes.count', {
            defaultValue: 'Used in {{count, number}} vote',
            defaultValue_other: 'Used in {{count, number}} votes',
            count: rows.length,
          })}
        </Button>
      </Popover.Trigger>
      <Popover.Positioner>
        <Popover.Content width='sm'>
          <Popover.Body>
            <Popover.Title textStyle='label'>
              {t('members.censuses.votes.title', { defaultValue: 'Votes with this census' })}
            </Popover.Title>
            <Flex direction='column' gap='1' mt='2'>
              {rows.map(({ process, state }) => (
                <Flex key={process.id} justify='space-between' align='center' gap='3'>
                  <Text textStyle='body-sm' truncate>
                    {text(process.title) || process.id}
                  </Text>
                  <ProcessStatus state={state} />
                </Flex>
              ))}
            </Flex>
            <Text textStyle='caption' mt='3'>
              {t('members.censuses.votes.note', {
                defaultValue:
                  'Votes follow this census: adding or removing members also changes the votes in progress.',
              })}
            </Text>
          </Popover.Body>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}
