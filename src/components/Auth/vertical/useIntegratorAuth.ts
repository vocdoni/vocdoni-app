import { useTranslation } from 'react-i18next'
import { GenericVertical } from '~constants/verticals'
import type { ShowcaseContent } from './AuthShowcase'
import type { TrustBarContent } from './AuthTrustBar'
import { useVerticalCopy } from './copy'
import { GenericLogos, getTrustLogos, getWithheldLogos } from './logos'
import { GenericAccent } from './registry'
import { useIntegratorTestimonials } from './testimonials'

/**
 * What the integrators sign-in shows beside and below its card: a partner's quote and the generic
 * customer row. Never a vertical: `?type=` belongs to the account flow, and a sector stored earlier in
 * the session would otherwise brand a screen that speaks to integrators.
 */
export const useIntegratorAuth = (): { showcase: ShowcaseContent; trustBar: TrustBarContent } => {
  const { t, i18n } = useTranslation()
  const copy = useVerticalCopy()[GenericVertical]
  const [testimonial] = useIntegratorTestimonials()
  const withheld = getWithheldLogos(i18n.resolvedLanguage ?? i18n.language)

  return {
    showcase: {
      accent: GenericAccent,
      copy: { label: t('auth.integrators.showcase_label', { defaultValue: 'Integrators' }) },
      testimonial: testimonial ?? null,
    },
    trustBar: {
      copy: { trustBar: copy.trustBar },
      logos: getTrustLogos(GenericLogos.filter((id) => !withheld.has(id))),
    },
  }
}
