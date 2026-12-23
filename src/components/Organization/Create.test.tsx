import '@testing-library/jest-dom'
import userEvent from '@testing-library/user-event'
import { act, createTestI18n, render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { OrganizationCreate } from './Create'

const mockLanguages = vi.hoisted(() => ({
  data: { languages: ['en', 'es', 'ca'], default: 'en' },
  isLoading: false,
  isError: false,
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({
    bearedFetch: vi.fn(),
    refreshAddresses: vi.fn(),
  }),
}))

vi.mock('~components/AnalyticsProvider', () => ({
  useAnalytics: () => ({
    trackEvent: vi.fn(),
  }),
}))

vi.mock('~src/queries/organization', () => ({
  useOrganizationTypes: () => ({ data: [], isLoading: false, isError: false }),
  useRoles: () => ({ data: [], isLoading: false, isError: false }),
  useOrganizationLanguages: () => mockLanguages,
}))

// i18next only resolves to a language that has some translations loaded
const renderCreate = async (lng: string) => {
  const translations = { common: { placeholder: 'placeholder' } }
  const i18nInstance = await createTestI18n({
    lng,
    resources: { en: translations, es: translations, ca: translations },
  })
  await act(async () => {
    render(
      <TestMemoryRouter>
        <OrganizationCreate />
      </TestMemoryRouter>,
      { i18nInstance }
    )
  })
  return i18nInstance
}

// The selectors are chakra-react-select comboboxes labelled through their FormLabel
const selectOption = async (
  user: ReturnType<typeof userEvent.setup>,
  label: RegExp | string,
  option: RegExp | string
) => {
  await user.click(screen.getByRole('combobox', { name: label }))
  // By text rather than role+name: a name query walks every one of the ~250 country options
  await user.click(await screen.findByText(option))
}

// The picked language is the only place its native name is rendered once the menu closes
const expectLanguage = (name: string) => waitFor(() => expect(screen.getByText(name)).toBeInTheDocument())

describe('OrganizationCreate default communications language', () => {
  beforeEach(() => {
    mockLanguages.data = { languages: ['en', 'es', 'ca'], default: 'en' }
  })

  it('defaults to the current UI language and follows it', async () => {
    const i18n = await renderCreate('ca')
    await expectLanguage('Català')

    await act(() => i18n.changeLanguage('es'))
    await expectLanguage('Español')
  })

  it('does not change with the selected country', async () => {
    const user = userEvent.setup()
    await renderCreate('ca')

    await selectOption(user, /country/i, /Spain/)
    await expectLanguage('Català')
  })

  it('falls back to the API default when the UI language is not served', async () => {
    mockLanguages.data = { languages: ['en', 'es'], default: 'es' }
    await renderCreate('ca')
    await expectLanguage('Español')
  })

  it('keeps a manually picked language when the UI language changes', async () => {
    const user = userEvent.setup()
    const i18n = await renderCreate('en')

    await selectOption(user, /communications language/i, 'Català')
    await act(() => i18n.changeLanguage('es'))

    await expectLanguage('Català')
  })
})
