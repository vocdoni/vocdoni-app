import { AuthShowcase, AuthTrustBar, useIntegratorAuth } from '~components/Auth/vertical'
import { Routes } from '~routes'
import { AuthLayout } from './LayoutAuth'

// Same chrome as the account screens: a partner's quote beside the form and the customer row below it.
const LayoutIntegratorsAuth = () => {
  const { showcase, trustBar } = useIntegratorAuth()

  return (
    <AuthLayout
      signInPath={Routes.integrators.signIn}
      aside={<AuthShowcase vertical={showcase} />}
      footer={<AuthTrustBar vertical={trustBar} />}
    />
  )
}

export default LayoutIntegratorsAuth
