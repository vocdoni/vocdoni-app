import { Box, Flex } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { PageTitle } from '~components/ui/PageTitle'
import { MembersRail } from './Rail/MembersRail'

export type MemberbaseTabsContext = {
  search: string
  setSearch: (search: string) => void
  debouncedSearch: string
  submitSearch: () => void
  resetSearch: () => void
}

export const MemberbaseTabs = () => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const submitSearch = () => {
    setDebouncedSearch(search)
  }
  const resetSearch = () => {
    setSearch('')
    setDebouncedSearch('')
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
    }, 250)

    return () => clearTimeout(timer)
  }, [search])

  return (
    <>
      <PageTitle>
        {t('memberbase.title', {
          defaultValue: 'Members',
        })}
      </PageTitle>
      <Flex direction={{ base: 'column', lg: 'row' }} gap='5' align='flex-start'>
        <MembersRail resetSearch={resetSearch} />
        <Box flex='1' minW='0'>
          <Outlet context={{ search, setSearch, debouncedSearch, submitSearch, resetSearch }} />
        </Box>
      </Flex>
    </>
  )
}
