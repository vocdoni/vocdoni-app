import { useMutation, UseMutationOptions } from '@tanstack/react-query'
import { api, ApiEndpoints } from '~components/Auth/api'
import type { MFAChallenge } from '~components/Auth/mfa'

export type LoginResponse = { token: string; expirity: string }

// An account with a second factor gets a challenge instead of a session.
type LoginResult = LoginResponse | MFAChallenge

export interface ILoginParams {
  email: string
  password: string
}

export interface IRegisterParams {
  firstName: string
  lastName: string
  email: string
  password: string
  confirm_password: string
}

export interface IVerifyParams {
  email: string
  code: string
}

export interface IResendVerificationParams {
  email: string
}

export const useLogin = (options?: Omit<UseMutationOptions<LoginResult, Error, ILoginParams>, 'mutationFn'>) => {
  return useMutation<LoginResult, Error, ILoginParams>({
    mutationFn: (params: ILoginParams) => api<LoginResult>(ApiEndpoints.Login, { body: params, method: 'POST' }),
    ...options,
  })
}

export const useRegister = (
  options?: Omit<UseMutationOptions<LoginResponse, Error, IRegisterParams>, 'mutationFn'>
) => {
  return useMutation<LoginResponse, Error, IRegisterParams>({
    mutationFn: (params: IRegisterParams) =>
      api<LoginResponse>(ApiEndpoints.Register, { body: params, method: 'POST' }),
    ...options,
  })
}

export const useVerifyMail = (
  options?: Omit<UseMutationOptions<LoginResponse, Error, IVerifyParams>, 'mutationFn'>
) => {
  return useMutation<LoginResponse, Error, IVerifyParams>({
    mutationFn: (params: IVerifyParams) => api<LoginResponse>(ApiEndpoints.Verify, { body: params, method: 'POST' }),
    ...options,
  })
}

export const useResendVerificationMail = (
  options?: Omit<UseMutationOptions<void, Error, IResendVerificationParams>, 'mutationFn'>
) => {
  return useMutation<void, Error, IResendVerificationParams>({
    mutationFn: (params: IResendVerificationParams) =>
      api<void>(ApiEndpoints.VerifyCode, { body: params, method: 'POST' }),
    ...options,
  })
}
