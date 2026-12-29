import { Separator, Stack } from '@chakra-ui/react'
import UserProfile from '~components/Dashboard/Menu/UserProfile'

/** Where the sidebar's account menu goes, under a rule. */
export const SidebarAccount = () => (
  <Stack gap='1'>
    <Separator />
    <UserProfile />
  </Stack>
)
