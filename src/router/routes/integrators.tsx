// Integrators private app - separate dashboard for integrator organizations
import { Navigate } from 'react-router'
import Error from '~elements/Error'
import LayoutIntegrators from '~elements/LayoutIntegrators'
import LayoutIntegratorsAuth from '~elements/LayoutIntegratorsAuth'
import AccountProtectedRoute from '~src/router/AccountProtectedRoute'
import IntegratorOrgGuard from '~src/router/IntegratorOrgGuard'
import NonLoggedRoute from '~src/router/NonLoggedRoute'
import { useWalletAccess } from '~queries/wallet'
import { redirectLegacyPath, Routes } from '.'
import { lazyElement } from '../lazy-page'
import { SuspenseLoader } from '../SuspenseLoader'

// Admins and managers can read the wallet, so they open on billing; everyone else gets support.
const ConfigurationIndex = () => {
  const { canView } = useWalletAccess()
  const target = canView ? Routes.integrators.configuration.billing : Routes.integrators.configuration.support
  return <Navigate to={target} replace />
}

const IntegratorsDashboard = lazyElement(() => import('~elements/integrators'))
const IntegratorsSignin = lazyElement(() => import('~elements/integrators/signin'))
const IntegratorsSignup = lazyElement(() => import('~elements/integrators/signup'))
const IntegratorsPasswordForgot = lazyElement(() => import('~elements/integrators/password'))
const IntegratorsPasswordReset = lazyElement(() => import('~elements/integrators/password/reset'))
const IntegratorsConfiguration = lazyElement(() => import('~elements/integrators/configuration'))
const WalletPanel = lazyElement(() => import('~components/Wallet/Wallet'))
const IntegratorsManagedOrganizations = lazyElement(() => import('~elements/integrators/organizations'))
const IntegratorsApiKeys = lazyElement(() => import('~elements/integrators/api-keys'))
const OrganizationSupport = lazyElement(() => import('~components/Organization/Dashboard/Support'))

// Independent single-column sign in / sign up for the integrators app.
export const useIntegratorsAuthRoutes = () => {
  return {
    element: <NonLoggedRoute redirectTo={Routes.integrators.base} />,
    errorElement: <Error />,
    children: [
      {
        element: <LayoutIntegratorsAuth />,
        children: [
          {
            path: Routes.integrators.signIn,
            element: (
              <SuspenseLoader>
                <IntegratorsSignin />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.integrators.signUp,
            element: (
              <SuspenseLoader>
                <IntegratorsSignup />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.integrators.recovery,
            element: (
              <SuspenseLoader>
                <IntegratorsPasswordForgot />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.integrators.passwordReset,
            element: (
              <SuspenseLoader>
                <IntegratorsPasswordReset />
              </SuspenseLoader>
            ),
          },
        ],
      },
    ],
  }
}

export const useIntegratorsRoutes = () => {
  return {
    element: (
      <SuspenseLoader>
        <AccountProtectedRoute signInRoute={Routes.integrators.signIn} />
      </SuspenseLoader>
    ),
    // Safety net for crashes in the guards or the layout. Pages below have their own, so their
    // crashes render inside the integrators shell.
    errorElement: <Error />,
    children: [
      {
        // Layout first (always-visible sidebar/shell), then the guard renders either the pages,
        // the provisioning state, or the "not an integrator yet" notice in the content area.
        element: (
          <SuspenseLoader>
            <LayoutIntegrators />
          </SuspenseLoader>
        ),
        children: [
          {
            // Guard that provisions an integrator org when missing and shows the not-integrator
            // notice for non-integrator orgs.
            element: (
              <SuspenseLoader>
                <IntegratorOrgGuard />
              </SuspenseLoader>
            ),
            children: [
              {
                path: Routes.integrators.base,
                element: (
                  <SuspenseLoader>
                    <IntegratorsDashboard />
                  </SuspenseLoader>
                ),
                errorElement: <Error />,
              },
              {
                path: Routes.integrators.managedOrganizations,
                element: (
                  <SuspenseLoader>
                    <IntegratorsManagedOrganizations />
                  </SuspenseLoader>
                ),
                errorElement: <Error />,
              },
              {
                path: Routes.integrators.apiKeys,
                element: (
                  <SuspenseLoader>
                    <IntegratorsApiKeys />
                  </SuspenseLoader>
                ),
                errorElement: <Error />,
              },
              {
                path: Routes.integrators.configuration.base,
                element: (
                  <SuspenseLoader>
                    <IntegratorsConfiguration />
                  </SuspenseLoader>
                ),
                errorElement: <Error />,
                children: [
                  {
                    index: true,
                    element: <ConfigurationIndex />,
                  },
                  {
                    path: Routes.integrators.configuration.billing,
                    element: (
                      <SuspenseLoader>
                        <WalletPanel />
                      </SuspenseLoader>
                    ),
                  },
                  {
                    path: Routes.integrators.configuration.billingReturn,
                    element: (
                      <SuspenseLoader>
                        <WalletPanel />
                      </SuspenseLoader>
                    ),
                  },
                  {
                    path: Routes.integrators.configuration.legacySubscription,
                    ...redirectLegacyPath(Routes.integrators.configuration.billing),
                  },
                  {
                    path: Routes.integrators.configuration.legacyWallet,
                    ...redirectLegacyPath(Routes.integrators.configuration.billing),
                  },
                  {
                    path: Routes.integrators.configuration.legacyWalletReturn,
                    ...redirectLegacyPath(Routes.integrators.configuration.billingReturn),
                  },
                  {
                    path: Routes.integrators.configuration.support,
                    element: (
                      <SuspenseLoader>
                        <OrganizationSupport />
                      </SuspenseLoader>
                    ),
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  }
}
