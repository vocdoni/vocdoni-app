import { isValidElement } from 'react'
import { renderHook } from '@testing-library/react'
import Error from '~elements/Error'
import { useAuthRoutes, useCreateOrganizationRoutes } from './auth'

describe('auth routes', () => {
  it('attaches a top-level errorElement to useAuthRoutes', () => {
    const { result } = renderHook(() => useAuthRoutes())

    expect(isValidElement(result.current.errorElement)).toBe(true)
    expect(result.current.errorElement.type).toBe(Error)
  })

  it('attaches a top-level errorElement to useCreateOrganizationRoutes', () => {
    const { result } = renderHook(() => useCreateOrganizationRoutes())

    expect(isValidElement(result.current.errorElement)).toBe(true)
    expect(result.current.errorElement.type).toBe(Error)
  })
})
