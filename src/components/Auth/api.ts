import { VocdoniApiError } from '@vocdoni/api-client'
import i18n from '~i18n'
import { getActiveI18n, getActiveLanguage } from '~i18n/active-language'

type MethodTypes = 'GET' | 'POST' | 'PUT' | 'DELETE'

// `api` is imperative, non-React infrastructure called from React Query, so it
// can't read runtime config through usePageContext(). The SaaS base URL is
// injected once from the React layer (see AppProviders, which reads it from
// Vike's globalContext via useAppEnv) instead of a build-time value.
let saasBaseUrl: string | undefined

export const configureApiBaseUrl = (url?: string) => {
  saasBaseUrl = url
}

export enum ApiEndpoints {
  InviteAccept = 'organizations/{address}/users/accept',
  // Path-less: the integrator organization is resolved server-side from the authenticated session.
  Integrator = 'integrator',
  ManagedOrganizations = 'integrator/organizations',
  OrganizationApiKeys = 'integrator/organizations/{orgAddress}/apikeys',
  OrganizationApiKey = 'integrator/organizations/{orgAddress}/apikeys/{keyId}',
  Login = 'auth/login',
  Job = 'jobs/{jobId}',
  ProcessEndDate = 'processes/{processId}/endDate',
  ProcessMetadata = 'processes/{processId}/metadata',
  ProcessMetadataHistory = 'processes/{processId}/metadata/history',
  Me = 'users/me',
  Organization = 'organizations/{address}',
  OrganizationUsers = 'organizations/{address}/users',
  OrganizationUser = 'organizations/{address}/users/{userId}',
  OrganizationPendingUsers = 'organizations/{address}/users/pending',
  OrganizationPendingUser = 'organizations/{address}/users/pending/{inviteId}',
  Organizations = 'organizations',
  OrganizationsLanguages = 'organizations/languages',
  OrganizationsRoles = 'organizations/roles',
  OrganizationsTypes = 'organizations/types',
  OrganizationsSupport = 'organizations/{address}/ticket',
  OrganizationMeta = 'organizations/{address}/meta',
  OrganizationMembers = 'organizations/{address}/members',
  OrganizationGroups = 'organizations/{address}/groups',
  OrganizationGroup = 'organizations/{address}/groups/{groupId}',
  OAuthExchange = 'oauth/exchange',
  OAuthLinkStart = 'auth/oauth/{provider}/start',
  OAuthStart = 'oauth/{provider}/start',
  OrganizationLabels = 'organizations/{address}/labels',
  OrganizationLabel = 'organizations/{address}/labels/{labelId}',
  OrganizationMembersSummary = 'organizations/{address}/members/summary',
  OrganizationMembersLabels = 'organizations/{address}/members/labels',
  OrganizationMembersImportCheck = 'organizations/{address}/members/import/check',
  OrganizationMembersImport = 'organizations/{address}/members/imports/{importId}',
  OrganizationMembersImportRevert = 'organizations/{address}/members/imports/{importId}/revert',
  OrganizationMembersReview = 'organizations/{address}/members/review',
  OrganizationMembersReviewResolve = 'organizations/{address}/members/review/{itemId}/resolve',
  OrganizationMembersNextNumber = 'organizations/{address}/members/next-number',
  OrganizationMembersDuplicates = 'organizations/{address}/members/duplicates',
  OAuthUnlink = 'auth/oauth/{provider}',
  Password = 'users/password',
  PasswordRecovery = 'users/password/recovery',
  PasswordReset = 'users/password/reset',
  PasswordSetup = 'users/me/password/setup',
  PasswordSetupVerify = 'users/me/password/setup/verify',
  Register = 'users',
  Verify = 'users/verify',
  VerifyCode = 'users/verify/code',
  Storage = 'storage',
}

export enum ErrorCode {
  // HTTP errors
  BadRequest = 400,
  Unauthorized = 401,
  // Custom API errors
  AuthenticationRequired = 40001,
  MalformedJSONBody = 40004,
  MalformedURLParam = 40010,
  UserNotVerified = 40014,
  UserAlreadyVerified = 40015,
  VerificationMaxAttempts = 40017,
  DraftLimitReached = 40031,
  InvalidData = 40037,
  UserAlreadyHasPassword = 40045,
  ProviderAlreadyLinkedToThisAccount = 40042,
  ProviderAlreadyLinkedToAnotherAccount = 40044,
  OAuthLinkRequired = 40906,
  OAuthEmailMismatch = 40907,
  ImportNotRevertible = 40911,
  ImportPastRevertWindow = 40912,
  ImportMemberEdited = 40913,
  ImportInProgress = 40914,
  DuplicateConflict = 40901,
  UpdateWouldCreateDuplicates = 40902,
  PublishInProgress = 40903,
  MembersLimitReached = 40145,
  CensusMemberAlreadySignedFor = 40173,
  Maintenance = 50304,
  MaxLabelsReached = 40189,
  LabelNameAlreadyExists = 40909,
  ImportBusy = 50302,
  /** Answered by a review resolve of an item that is gone */
  ReviewItemNotFound = 40191,
}

interface IApiError {
  error: string
  code?: number
  // Error-specific payload, e.g. the quote of a 402 payment error
  data?: unknown
}

export class ApiError extends Error {
  public response: Response
  public apiError: IApiError

  constructor(apiError?: IApiError, response?: Response) {
    super(apiError?.error ? apiError.error : 'undefined api error')
    this.response = response
    this.apiError = apiError
  }
}

export class UnauthorizedApiError extends ApiError {}

class BadRequestApiError extends ApiError {}

export class UnverifiedApiError extends ApiError {}

class UserAlreadyVerifiedApiError extends ApiError {}

/**
 * Whether the API answered with a definitive "no" (a 4xx), rather than failing to be reached.
 * Retrying those only delays the answer; a timeout (408) or a rate limit (429) can still pass.
 */
export const isClientError = (error: unknown): boolean => {
  if (error instanceof UnauthorizedApiError) return true
  const status =
    error instanceof VocdoniApiError ? error.status : error instanceof ApiError ? error.response?.status : undefined
  return status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429
}

export type ApiErrorDetails = {
  code?: number
  data?: unknown
}

// The app talks to the backend through both its own `api()` (ApiError) and the integrator SDK
// (VocdoniApiError); both carry the parsed error body, just under different names. Undefined
// for any other error.
export const apiErrorDetails = (error: unknown): ApiErrorDetails | undefined => {
  if (error instanceof ApiError) return { code: error.apiError?.code, data: error.apiError?.data }
  if (error instanceof VocdoniApiError) {
    const body = error.body as { data?: unknown } | undefined
    return { code: error.code, data: error.data ?? body?.data }
  }
  return undefined
}

export const getApiErrorMessage = (error: unknown) => {
  if (!error) return undefined
  if (error instanceof ApiError) {
    return error.apiError?.error || error.message
  }

  if (typeof error === 'object' && error !== null) {
    const maybeError = error as { apiError?: { error?: string }; message?: string }
    return maybeError.apiError?.error || maybeError.message
  }

  return undefined
}

export type ApiParams = {
  body?: unknown
  method?: MethodTypes
  headers?: Headers
}

export const api = <T>(
  path: string,
  { body, method = 'GET', headers = new Headers({}) }: ApiParams = {}
): Promise<T> => {
  const isFormData = typeof body === 'object' && body instanceof FormData
  // Append headers when not present
  if (!headers.has('Content-Type') && !isFormData) {
    headers.append('Content-Type', 'application/json')
  }
  // Format body if it's an object (and not FormData)
  const formatted = isFormData || typeof body === 'string' ? body : JSON.stringify(body)
  // Backend-rendered mail follows this param. Prefer the instance the React tree
  // registered: localized routes use a per-page one, and only it follows an in-place
  // switch; the module singleton covers callers outside a rendered tree.
  const [basePath, queryString] = path.split('?', 2)
  const params = new URLSearchParams(queryString || '')
  const lang = getActiveLanguage() ?? i18n.language
  if (lang) {
    params.set('lang', lang)
  }
  path = `${basePath}?${params.toString()}`

  // Fail loudly if the base URL was never injected (e.g. a non-Vike render or a
  // test that forgot to configure it) rather than silently fetching `undefined/...`.
  if (!saasBaseUrl) {
    throw new Error('SaaS API base URL is not configured. Call configureApiBaseUrl() before using api().')
  }

  return fetch(`${saasBaseUrl}/${path}`, {
    method,
    headers,
    body: formatted,
  })
    .then(async (response) => {
      const sanitized = (await response.text()).replace('\n', '')
      // Parse error response
      if (!response.ok) {
        let error: IApiError
        try {
          error = JSON.parse(sanitized) as IApiError
        } catch (e) {
          // A non-JSON body comes from a proxy in front of the backend (e.g. an HTML 503 page while
          // the backend is down), so it is never shown to the user. Translated with the instance on screen,
          // like the lang param above: the singleton keeps the browser language on localized routes.
          const screenI18n = getActiveI18n() ?? i18n
          error = {
            error: screenI18n.t('error.service_unavailable', {
              defaultValue: 'The service is temporarily unavailable. Please try again in a few minutes.',
            }),
          }
        }
        // Handle unauthorized error
        if (response.status === ErrorCode.Unauthorized) {
          if (error?.code === ErrorCode.UserNotVerified) {
            throw new UnverifiedApiError(error, response)
          }
          throw new UnauthorizedApiError(error, response)
        }

        if (response.status === ErrorCode.BadRequest) {
          if (error?.code === ErrorCode.UserAlreadyVerified) {
            throw new UserAlreadyVerifiedApiError(error, response)
          }
          throw new BadRequestApiError(error, response)
        }

        throw new ApiError(error, response)
      }
      return sanitized ? (JSON.parse(sanitized) as T) : undefined
    })
    .catch((error: Error | IApiError) => {
      throw error
    })
}
