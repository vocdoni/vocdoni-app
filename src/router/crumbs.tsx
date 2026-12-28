import type { TFunction } from 'i18next'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { useMatches } from 'react-router'
import { Breadcrumb, type Crumb } from '~components/ui/Breadcrumb'

export type RouteCrumb = { label: (t: TFunction) => string; to?: string }
export type CrumbHandle = { crumb: RouteCrumb }

/** A route `handle` that puts the route on the trail; `to` is needed on a route with no path of its own. */
export const crumb = (label: RouteCrumb['label'], to?: string): CrumbHandle => ({ crumb: { label, to } })

/** The trail of the routes matched now: every crumb but the last links to its page. */
const useRouteCrumbs = (): Crumb[] => {
  const { t } = useTranslation()
  const routes = useMatches().flatMap((match) => {
    const handle = match.handle as Partial<CrumbHandle> | undefined
    return handle?.crumb ? [{ crumb: handle.crumb, pathname: match.pathname }] : []
  })

  return routes.map(({ crumb, pathname }, index) => ({
    label: crumb.label(t),
    to: index < routes.length - 1 ? (crumb.to ?? pathname) : undefined,
  }))
}

/** The trail of the current route, rendered where a page puts its breadcrumb. */
export const RouteBreadcrumb = (): ReactElement | null => {
  const { t } = useTranslation()
  const items = useRouteCrumbs()

  return <Breadcrumb label={t('navigation.breadcrumb', { defaultValue: 'Breadcrumb' })} items={items} />
}
