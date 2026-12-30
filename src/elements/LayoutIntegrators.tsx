import React from 'react'
import { useIntegratorNavigation } from '~components/Dashboard/Shell/navigation'
import { ShellOrganizationProvider } from '~components/Dashboard/Shell/ShellOrganizationProvider'
import DashboardShell from '~elements/DashboardShell'

// The navigation counts read the selected organization, so the hook runs inside the provider.
const IntegratorShell = () => <DashboardShell navigation={useIntegratorNavigation()} />

// The integrator app reuses the admin frame; only its navigation differs.
const LayoutIntegrators: React.FC = () => (
  <ShellOrganizationProvider>
    <IntegratorShell />
  </ShellOrganizationProvider>
)

export default LayoutIntegrators
