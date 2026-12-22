import { Box, Flex, Stack } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { PageTitle } from '~components/ui/PageTitle'
import { useCensusParam } from './Members/membersNavigation'
import { MembersRail } from './Rail/MembersRail'

export type MemberbaseTabsContext = {
  search: string
  setSearch: (search: string) => void
  debouncedSearch: string
  submitSearch: () => void
}

export const MemberbaseTabs = () => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const submitSearch = () => {
    setDebouncedSearch(search)
  }
  const { censusId } = useCensusParam()

  // A census is a different list: the search of the one before does not carry over, however the census was opened.
  useEffect(() => {
    setSearch('')
    setDebouncedSearch('')
  }, [censusId])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
    }, 250)

    return () => clearTimeout(timer)
  }, [search])

  return (
    // The title keeps the votes page's distance from its content (its header stack).
    <Stack gap={{ base: '5', md: '6', lg: '8' }} w='full'>
      <PageTitle>
        {t('memberbase.title', {
          defaultValue: 'Members',
        })}
      </PageTitle>
      <Flex direction={{ base: 'column', lg: 'row' }} gap='5' align='flex-start'>
        <MembersRail />
        <Box flex='1' minW='0' w='full'>
          <Outlet context={{ search, setSearch, debouncedSearch, submitSearch }} />
        </Box>
      </Flex>
    </Stack>
  )
}
