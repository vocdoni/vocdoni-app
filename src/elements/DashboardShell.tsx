import { Flex } from '@chakra-ui/react'
import React from 'react'
import { HelpProvider } from '~components/Dashboard/Shell/HelpProvider'
import { NavDrawer } from '~components/Dashboard/Shell/NavDrawer'
import type { ShellNavigation } from '~components/Dashboard/Shell/navigation'
import { ShellProvider } from '~components/Dashboard/Shell/ShellProvider'
import { Sidebar } from '~components/Dashboard/Shell/Sidebar'
import { TopBar } from '~components/Dashboard/Shell/TopBar'
import AnnouncementBanner from '~components/Layout/AnnouncementBanner'
import DemoBanner from '~components/Layout/DemoBanner'
import { OrganizationGate } from '~components/Organization/OrganizationGate'
import { DashboardOutlet } from '~elements/DashboardOutlet'

/**
 * The frame shared by the admin and integrator apps: from `lg` a sidebar, below it a top bar whose button opens the
 * same navigation in a drawer. The apps differ only in the `navigation` they pass.
 */
const DashboardShell: React.FC<{ navigation: ShellNavigation }> = ({ navigation }) => (
  <ShellProvider>
    <HelpProvider>
      <Flex minH='dvh' w='full' bg='surface.canvas'>
        <Sidebar navigation={navigation} />
        <Flex flex='1 1 0' flexDirection='column' minW='0'>
          <TopBar />
          <DemoBanner />
          <AnnouncementBanner />
          <OrganizationGate>
            <DashboardOutlet />
          </OrganizationGate>
        </Flex>
        <NavDrawer navigation={navigation} />
      </Flex>
    </HelpProvider>
  </ShellProvider>
)

export default DashboardShell
