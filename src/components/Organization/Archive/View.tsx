import { Avatar, Box, Button, Card, Flex, Heading, Link, Text, VStack } from '@chakra-ui/react'
import { SectionHeader } from '~components/ui/SectionHeader'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { editorTextRemarkPlugins } from '~components/ui/editorTextRemarkPlugins'
import { Markdown } from '~components/ui/Markdown'
import { RouterAwareLink } from '~components/RouterAwareLink'
import { EmptyState } from '~components/ui/EmptyState'
import { StatusBadge } from '~components/ui/StatusBadge'
import { useDateFns } from '~i18n/use-date-fns'
import { usePublicLanguage } from '~i18n/usePublicLanguage'
import { useAppEnv } from '~src/app-env'
import { useLocalizedText } from '~src/legacy/use-localized-text'
import {
  fetchLegacyOrganizationElections,
  getVochainGatewayUrl,
  type LegacyElectionListItem,
  type LegacyElectionsPage,
  type LegacyOrganization,
} from '~src/legacy/vochain-archive'
import { getPublicProcessPath } from '~src/ssr/public-pages'
import { PageSection } from '~components/ui/PageContainer'

const ElectionRow = ({ election }: { election: LegacyElectionListItem }) => {
  const { t } = useTranslation()
  const { format } = useDateFns()
  const localize = useLocalizedText()
  const publicLanguage = usePublicLanguage()

  const title = localize(election.title) || election.id

  return (
    <Card.Root variant='outline' size='sm'>
      <Card.Body>
        <Flex justify='space-between' align='center' gap='4' flexWrap='wrap'>
          <Box flex='1' minW='0'>
            <Link asChild emphasis='medium'>
              <RouterAwareLink to={getPublicProcessPath({ id: election.id, language: publicLanguage })}>
                <Text truncate>{title}</Text>
              </RouterAwareLink>
            </Link>
            <Text textStyle='body-sm' color='fg.muted'>
              {t('election.ends_on', {
                defaultValue: 'Ends on {{date}}',
                date: format(election.endDate, t('organization.date_format')),
              })}
            </Text>
          </Box>
          <Flex align='center' gap='3' flexShrink={0}>
            <StatusBadge colorPalette={election.status === 'ONGOING' ? 'success' : 'gray'}>
              {election.status}
            </StatusBadge>
            <Text textStyle='body-sm' whiteSpace='nowrap'>
              {t('election.total_votes', { defaultValue: '{{totalVotes}} votes', totalVotes: election.voteCount })}
            </Text>
          </Flex>
        </Flex>
      </Card.Body>
    </Card.Root>
  )
}

/**
 * Read-only public page for a legacy-only (vochain archive) organization:
 * account metadata plus its archived elections with load-more pagination.
 * Organizations known to the SaaS API render the regular v2 page instead.
 */
const ArchiveOrganizationView = ({
  organization,
  initialElectionsPage,
}: {
  organization: LegacyOrganization
  initialElectionsPage?: LegacyElectionsPage
}) => {
  const { t } = useTranslation()
  const localize = useLocalizedText()
  const { VOCDONI_ENVIRONMENT } = useAppEnv()
  const [elections, setElections] = useState<LegacyElectionListItem[]>(initialElectionsPage?.elections ?? [])
  const [pagination, setPagination] = useState(initialElectionsPage?.pagination)
  const [loading, setLoading] = useState(false)

  const name = localize(organization.account?.name) || organization.address
  const description = localize(organization.account?.description)
  const hasMore = pagination?.nextPage !== null && pagination?.nextPage !== undefined

  const loadMore = async () => {
    if (!pagination || loading) return

    setLoading(true)
    try {
      const nextPage = await fetchLegacyOrganizationElections(
        getVochainGatewayUrl(VOCDONI_ENVIRONMENT),
        organization.address,
        pagination.nextPage ?? pagination.currentPage + 1
      )
      setElections((current) => [...current, ...nextPage.elections])
      setPagination(nextPage.pagination)
    } finally {
      setLoading(false)
    }
  }

  return (
    <PageSection
      size='narrow'
      display='flex'
      flexDirection='column'
      alignItems='stretch'
      gap='6'
      px='4'
      py='8'
      w='full'
    >
      <Flex align='center' gap='4'>
        <Avatar.Root size='xl'>
          {organization.account?.avatar && <Avatar.Image src={organization.account.avatar} alt={name} />}
          <Avatar.Fallback name={name} />
        </Avatar.Root>
        <Box>
          <Heading as='h1' textStyle='display'>
            {name}
          </Heading>
          <Text textStyle='body-sm' color='fg.muted'>
            {organization.address}
          </Text>
        </Box>
      </Flex>

      {description && <Markdown remarkPlugins={editorTextRemarkPlugins}>{description}</Markdown>}

      <VStack align='stretch' gap='3'>
        <SectionHeader title={t('organization.elections_list', { defaultValue: 'Voting processes' })} />
        {elections.length === 0 && (
          <EmptyState
            size='sm'
            title={t('organization.elections_list_empty.not_owner', {
              defaultValue: 'This organization has no voting processes yet.',
            })}
          />
        )}
        {elections.map((election) => (
          <ElectionRow key={election.id} election={election} />
        ))}
        {hasMore && (
          <Button onClick={loadMore} loading={loading} variant='outline' alignSelf='center'>
            {t('organization.elections_list_load_more', { defaultValue: 'Load more' })}
          </Button>
        )}
      </VStack>
    </PageSection>
  )
}

export default ArchiveOrganizationView
