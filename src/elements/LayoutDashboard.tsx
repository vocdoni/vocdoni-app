import React from 'react'
import { useAdminNavigation } from '~components/Dashboard/Shell/navigation'
import { ShellOrganizationProvider } from '~components/Dashboard/Shell/ShellOrganizationProvider'
import DashboardShell from '~elements/DashboardShell'

// The navigation counts read the selected organization, so the hook runs inside the provider.
const AdminShell = () => <DashboardShell navigation={useAdminNavigation()} />

const LayoutDashboard: React.FC = () => (
  <ShellOrganizationProvider>
    <AdminShell />
  </ShellOrganizationProvider>
)

export default LayoutDashboard
