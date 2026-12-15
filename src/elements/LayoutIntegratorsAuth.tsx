import { useTranslation } from 'react-i18next'
import { AuthShowcase, useIntegratorTestimonials } from '~components/Auth/vertical'
import { GenericAccent } from '~components/Auth/vertical/registry'
import { Routes } from '~routes'
import { AuthLayout } from './LayoutAuth'

// The integrators app shows a partner's quote beside the form, but no trust bar: its logo row is a customer list.
const LayoutIntegratorsAuth = () => {
  const { t } = useTranslation()
  const [testimonial] = useIntegratorTestimonials()
  const label = t('auth.integrators.showcase_label', { defaultValue: 'Integrators' })

  return (
    <AuthLayout
      signInPath={Routes.integrators.signIn}
      aside={<AuthShowcase vertical={{ accent: GenericAccent, copy: { label }, testimonial }} />}
    />
  )
}

export default LayoutIntegratorsAuth
