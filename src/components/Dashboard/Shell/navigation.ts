import { useTranslation } from 'react-i18next'
import { generatePath, matchPath } from 'react-router'
import { useMembersCount } from '~queries/members'
import { useOrganizationVotes } from '~queries/votes'
import { useWalletAccess } from '~queries/wallet'
import { Routes } from '~routes'
import {
  AddIcon,
  BillingIcon,
  ChatIcon,
  DashboardIcon,
  HomeIcon,
  type IconType,
  KeyIcon,
  OrganizationIcon,
  SettingsIcon,
  UsersIcon,
  VoteIcon,
} from '~theme/icons'

export type NavEntry = {
  id: string
  label: string
  icon: IconType
  to: string
  /** Paths that mark the entry as the current page; defaults to `to`, exact. */
  match?: { path: string; end?: boolean }[]
  /** Shown at the row's end when above zero. */
  count?: number
}

export type ShellNavigation = {
  home: { to: string; label: string }
  /** The admin app's "New vote". */
  action?: { to: string; label: string; icon: IconType }
  main: NavEntry[]
  foot: NavEntry[]
}

export const isCurrent = (entry: NavEntry, pathname: string): boolean =>
  (entry.match ?? [{ path: entry.to, end: true }]).some(({ path, end = true }) => !!matchPath({ path, end }, pathname))

// The sidebar counts need no more than a rough freshness, and reading the votes walks every page of the list.
const VOTES_COUNT_STALE_MS = 5 * 60_000

export const useAdminNavigation = (): ShellNavigation => {
  const { t } = useTranslation()
  const { data: votes } = useOrganizationVotes({ refetchInterval: false, staleTime: VOTES_COUNT_STALE_MS })
  const { total: members } = useMembersCount()
  const { canView: canViewWallet } = useWalletAccess()
  const { settings, processes, process, memberbase, base } = Routes.dashboard

  const billing: NavEntry = {
    id: 'billing',
    label: t('billing.title', { defaultValue: 'Billing' }),
    icon: BillingIcon,
    to: settings.billing,
    match: [{ path: settings.billing, end: false }],
  }

  return {
    home: { to: base, label: t('menu.brand_home', { defaultValue: 'Vocdoni, home' }) },
    action: {
      to: generatePath(Routes.processes.create),
      label: t('new_vote', { defaultValue: 'New vote' }),
      icon: AddIcon,
    },
    main: [
      { id: 'home', label: t('menu.home', { defaultValue: 'Home' }), icon: HomeIcon, to: base },
      {
        id: 'votes',
        label: t('menu.votes', { defaultValue: 'Votes' }),
        icon: VoteIcon,
        to: processes.base,
        match: [
          { path: processes.base, end: false },
          { path: process, end: false },
        ],
        // The votes page's "All" filter keeps every process, so its count is the length of the list.
        count: votes?.length || undefined,
      },
      {
        id: 'members',
        label: t('memberbase.title', { defaultValue: 'Members' }),
        icon: UsersIcon,
        to: memberbase.base,
        match: [{ path: memberbase.base, end: false }],
        count: members || undefined,
      },
    ],
    foot: [
      ...(canViewWallet ? [billing] : []),
      {
        id: 'organization',
        label: t('menu.organization_team', { defaultValue: 'Organization and team' }),
        icon: OrganizationIcon,
        to: settings.base,
        // Billing is a settings tab with its own row, so this one stands for the other tabs while that row exists.
        match: canViewWallet
          ? [
              { path: settings.base },
              { path: settings.organization, end: false },
              { path: settings.team, end: false },
              { path: settings.support, end: false },
            ]
          : [{ path: settings.base, end: false }],
      },
      // A plain link until the help panel replaces it, never marked: the settings row already is on that page.
      { id: 'help', label: t('menu.help', { defaultValue: 'Help' }), icon: ChatIcon, to: settings.support, match: [] },
    ],
  }
}

export const useIntegratorNavigation = (): ShellNavigation => {
  const { t } = useTranslation()
  const { base, managedOrganizations, apiKeys, configuration } = Routes.integrators
  const overview = t('integrators.overview', { defaultValue: 'Overview' })

  return {
    home: { to: base, label: overview },
    main: [
      { id: 'overview', label: overview, icon: DashboardIcon, to: base },
      {
        id: 'managed-organizations',
        label: t('integrators.managed.title', { defaultValue: 'Managed organizations' }),
        icon: OrganizationIcon,
        to: managedOrganizations,
        match: [{ path: managedOrganizations, end: false }],
      },
      {
        id: 'api-keys',
        label: t('integrators.api_keys.title', { defaultValue: 'API keys' }),
        icon: KeyIcon,
        to: apiKeys,
        match: [{ path: apiKeys, end: false }],
      },
      {
        id: 'configuration',
        label: t('integrators.configuration.title', { defaultValue: 'Configuration' }),
        icon: SettingsIcon,
        to: configuration.base,
        match: [{ path: configuration.base, end: false }],
      },
    ],
    foot: [],
  }
}
