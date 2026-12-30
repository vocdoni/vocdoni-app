// These aren't lazy loaded since they are main layouts and related components
import Error from '~elements/Error'
import LayoutAuth from '~elements/LayoutAuth'
import { Routes } from '.'
import { lazyElement } from '../lazy-page'
import AccountProtectedRoute from '../AccountProtectedRoute'
import NonLoggedRoute from '../NonLoggedRoute'
import { SuspenseLoader } from '../SuspenseLoader'

const AcceptInvite = lazyElement(() => import('~elements/account/invite'))
const OAuthCallback = lazyElement(() => import('~elements/account/oauth-callback'))
const Signin = lazyElement(() => import('~elements/account/signin'))
const SignUp = lazyElement(() => import('~elements/account/signup'))
const Verify = lazyElement(() => import('~elements/account/verify'))
const PasswordForgot = lazyElement(() => import('~elements/account/password'))
const PasswordReset = lazyElement(() => import('~elements/account/password/reset'))
const CreateOrganization = lazyElement(() => import('~elements/account/create-organization'))
const PasswordSetup = lazyElement(() => import('~elements/account/password/setup'))

const AuthElements = [
  {
    element: <NonLoggedRoute />,
    children: [
      {
        children: [
          {
            path: Routes.auth.signIn,
            element: (
              <SuspenseLoader>
                <Signin />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.auth.signUp,
            element: (
              <SuspenseLoader>
                <SignUp />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.auth.verify,
            element: (
              <SuspenseLoader>
                <Verify />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.auth.recovery,
            element: (
              <SuspenseLoader>
                <PasswordForgot />
              </SuspenseLoader>
            ),
          },
          {
            path: Routes.auth.passwordReset,
            element: (
              <SuspenseLoader>
                <PasswordReset />
              </SuspenseLoader>
            ),
          },
        ],
      },
    ],
  },
  {
    path: Routes.auth.acceptInvite,
    element: (
      <SuspenseLoader>
        <AcceptInvite />
      </SuspenseLoader>
    ),
  },
  {
    // outside NonLoggedRoute and AccountProtectedRoute: login and link flows both end here
    path: Routes.auth.oauthCallback,
    element: (
      <SuspenseLoader>
        <OAuthCallback />
      </SuspenseLoader>
    ),
  },
]

export const useAuthRoutes = () => {
  return {
    element: <LayoutAuth />,
    errorElement: <Error />,
    children: AuthElements,
  }
}

export const useCreateOrganizationRoutes = () => {
  return {
    element: (
      <SuspenseLoader>
        <AccountProtectedRoute />
      </SuspenseLoader>
    ),
    errorElement: <Error />,
    children: [
      {
        element: <LayoutAuth />,
        children: [
          {
            path: Routes.auth.organizationCreate,
            element: (
              <SuspenseLoader>
                <CreateOrganization />
              </SuspenseLoader>
            ),
          },
          {
            // Only behind AccountProtectedRoute, never PrivateAppGuard, so the emailed link opens
            // for every signed-in account, integrators included.
            path: Routes.auth.passwordSetup,
            element: (
              <SuspenseLoader>
                <PasswordSetup />
              </SuspenseLoader>
            ),
          },
        ],
      },
    ],
  }
}
