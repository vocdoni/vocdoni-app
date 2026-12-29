import { chakra, Icon } from '@chakra-ui/react'
import { useTheme } from 'next-themes'
import { type ReactElement, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router'
import { useAuth } from '~components/Auth/useAuth'
import { SheetMenu, type SheetMenuRootProps, useSheetMenuLayer } from '~components/ui/SheetMenu'
import { Routes } from '~routes'
import { useAppEnv } from '~src/app-env'
import { ChevronRightIcon, DarkThemeIcon, LightThemeIcon, SystemThemeIcon } from '~theme/icons'
import { useLanguageChoices } from './useLanguageChoices'
import type { Person } from './usePerson'
import { useReopenAfterRemount } from './useReopenAfterRemount'

type AccountMenuProps = Pick<SheetMenuRootProps, 'placement' | 'gutter' | 'tooltip'> & {
  /** Names this instance, so the one in use comes back after a language switch. */
  id: 'sidebar' | 'topbar'
  person: Person
  trigger: ReactElement
}

/** The signed-in person's menu (a sheet on a phone): profile, language, appearance, sign out and the legal links. */
export const AccountMenu = ({ id, person, ...props }: AccountMenuProps) => {
  const { t } = useTranslation()
  const { current } = useLanguageChoices()
  const { reopened, reopen, forget } = useReopenAfterRemount(id)
  const [open, setOpen] = useState(reopened)
  const [view, setView] = useState<'account' | 'languages'>('account')
  const inLanguages = view === 'languages'
  const showAccount = () => setView('account')

  return (
    <SheetMenu.Root
      {...props}
      label={
        inLanguages
          ? t('account_menu.language', { defaultValue: 'Language' })
          : t('account_menu.title', { defaultValue: 'Account' })
      }
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) showAccount()
        else forget()
      }}
      view={view}
      viewFocus={inLanguages ? current?.code : 'language'}
      onBack={inLanguages ? showAccount : undefined}
      initialFocus={reopened ? 'language' : undefined}
    >
      {inLanguages ? (
        <LanguageView onBack={showAccount} onSwitch={reopen} />
      ) : (
        <AccountView person={person} onLanguages={() => setView('languages')} />
      )}
    </SheetMenu.Root>
  )
}

const AccountView = ({ person, onLanguages }: { person: Person; onLanguages: () => void }) => {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const { current } = useLanguageChoices()
  // Only the sheet's rows say with a chevron that they lead somewhere
  const inSheet = useSheetMenuLayer() === 'sheet'

  return (
    <>
      <SheetMenu.Head title={person.name} description={person.email} />
      <SheetMenu.Separator />
      <SheetMenu.Group>
        <SheetMenu.Item value='account' asChild trailing={inSheet ? <Icon as={ChevronRightIcon} /> : undefined}>
          <RouterLink to={Routes.dashboard.profile}>
            {t('account_menu.profile', { defaultValue: 'My account' })}
          </RouterLink>
        </SheetMenu.Item>
        <SheetMenu.Item
          value='language'
          closeOnSelect={false}
          onSelect={onLanguages}
          aria-haspopup='menu'
          trailing={
            <>
              <chakra.span lang={current?.code}>{current?.name}</chakra.span>
              <Icon as={ChevronRightIcon} />
            </>
          }
        >
          {t('account_menu.language', { defaultValue: 'Language' })}
        </SheetMenu.Item>
      </SheetMenu.Group>
      <SheetMenu.Separator />
      <Appearance />
      <SheetMenu.Separator />
      <SheetMenu.Group>
        <SheetMenu.Item value='sign-out' onSelect={logout}>
          {t('account_menu.sign_out', { defaultValue: 'Sign out' })}
        </SheetMenu.Item>
      </SheetMenu.Group>
      <LegalLinks />
      <SheetMenu.Close />
    </>
  )
}

type Mode = 'system' | 'light' | 'dark'

const isMode = (value: string | undefined): value is Mode => value === 'system' || value === 'light' || value === 'dark'

const Appearance = () => {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()

  return (
    <SheetMenu.Segments<Mode>
      label={t('account_menu.appearance', { defaultValue: 'Appearance' })}
      value={isMode(theme) ? theme : 'system'}
      onValueChange={setTheme}
      options={[
        { value: 'system', icon: SystemThemeIcon, label: t('account_menu.automatic', { defaultValue: 'Automatic' }) },
        { value: 'light', icon: LightThemeIcon, label: t('account_menu.light', { defaultValue: 'Light' }) },
        { value: 'dark', icon: DarkThemeIcon, label: t('account_menu.dark', { defaultValue: 'Dark' }) },
      ]}
    />
  )
}

const LegalLinks = () => {
  const { t } = useTranslation()
  const { TERMS_OF_SERVICE_URL, PRIVACY_POLICY_URL } = useAppEnv()
  const links = [
    {
      value: 'terms',
      href: TERMS_OF_SERVICE_URL,
      label: t('account_menu.terms', { defaultValue: 'Terms of service' }),
    },
    { value: 'privacy', href: PRIVACY_POLICY_URL, label: t('account_menu.privacy', { defaultValue: 'Privacy' }) },
  ]

  return <SheetMenu.Links links={links.flatMap(({ href, ...link }) => (href ? [{ ...link, href }] : []))} />
}

const LanguageView = ({ onBack, onSwitch }: { onBack: () => void; onSwitch: () => void }) => {
  const { t } = useTranslation()
  const { languages, current, choose } = useLanguageChoices()
  const title = t('account_menu.language', { defaultValue: 'Language' })

  return (
    <>
      <SheetMenu.Back
        onSelect={onBack}
        aria-label={t('account_menu.language_back', { defaultValue: 'Language. Back to the account' })}
      >
        {title}
      </SheetMenu.Back>
      <SheetMenu.Separator />
      <SheetMenu.RadioGroup
        aria-label={title}
        value={current?.code ?? ''}
        closeOnSelect={false}
        onReselect={onBack}
        onValueChange={(code) => {
          onSwitch()
          choose(code)
          onBack()
        }}
      >
        {languages.map(({ code, name }) => (
          <SheetMenu.RadioItem key={code} value={code} lang={code}>
            {name}
          </SheetMenu.RadioItem>
        ))}
      </SheetMenu.RadioGroup>
    </>
  )
}
