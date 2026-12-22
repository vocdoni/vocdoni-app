import i18n from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '~src/test-utils'
import { useVerticalCopy } from './copy'
import { GenericLogos } from './logos'
import { useIntegratorAuth } from './useIntegratorAuth'

const genericCopy = renderHook(() => useVerticalCopy()).result.current.generic

afterEach(async () => {
  if (i18n.language !== 'en') {
    await act(async () => {
      await i18n.changeLanguage('en')
    })
  }
})

describe('useIntegratorAuth', () => {
  it('quotes an integrator over the generic customer row', () => {
    const { result } = renderHook(() => useIntegratorAuth())

    expect(result.current.showcase.testimonial?.id).toBe('henza')
    expect(result.current.trustBar.copy.trustBar).toBe(genericCopy.trustBar)
    expect(result.current.trustBar.logos.map((logo) => logo.id)).toEqual([...GenericLogos])
  })

  it('drops the logos withheld for the current language', async () => {
    // The test instance only carries `en`, and `resolvedLanguage` only moves to a language with a translation
    i18n.addResourceBundle('es', 'common', { language_probe: 'es' })
    const { result } = renderHook(() => useIntegratorAuth())
    await act(async () => {
      await i18n.changeLanguage('es')
    })

    const ids = result.current.trustBar.logos.map((logo) => logo.id)
    expect(ids).not.toContain('omnium')
    expect(ids).not.toContain('plataforma')
    expect(ids).toContain('henza')
  })
})
