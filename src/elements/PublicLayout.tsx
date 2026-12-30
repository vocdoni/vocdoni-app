import { Box, Flex } from '@chakra-ui/react'
import { lazy, PropsWithChildren, ReactNode, Suspense, useEffect, useState } from 'react'
import { COOKIE_CONSENT_CHANGE_EVENT, getCookieConsent } from '~components/Cookies/utils'
import AnnouncementBanner from '~components/Layout/AnnouncementBanner'
import DemoBanner from '~components/Layout/DemoBanner'
import { ErrorBoundary } from '~components/Layout/ErrorBoundary'
import Footer from '~components/Layout/Footer'
import Navbar from '~components/Navbar'
import { PageContainer } from '~components/ui/PageContainer'
import { stripPublicLanguagePrefix } from '~i18n/public-language'
import { Routes } from '~routes'
import { useAppEnv, useLanguagesEnv } from '~src/app-env'
import { useFollowSystemColorMode } from '~theme/color-mode'
import type { HeaderOrganizationLogo } from '~src/pages/shared/headerOrganizationLogo'

const CrispChat = lazy(() => import('~components/Layout/CrispChat'))

type PublicLayoutProps = PropsWithChildren<{
  pathname: string
  publicLanguageLinks?: Record<string, string>
  enableChat?: boolean
  showDashboardButton?: boolean
  /**
   * The organization logo of the process this page shows, when its brand shows one (resolved on the server, see
   * `resolveProcessBrand`). Header only: the footer logo stays Vocdoni in every deployment.
   */
  organizationLogo?: HeaderOrganizationLogo
  /** Replaces the navbar, for the shared-census home that brings its own logo and switchers. */
  header?: ReactNode
  // The shared-census home's other differences: no announcement banner, no space under the header
  // and the short footer, without its band.
  hideAnnouncement?: boolean
  flushContent?: boolean
  simpleFooter?: boolean
  /** The short TRY demo notice, for the pages voters land on. */
  shortDemoBanner?: boolean
}>

const PublicLayout = ({
  pathname,
  publicLanguageLinks,
  enableChat = true,
  showDashboardButton = true,
  organizationLogo,
  header,
  hideAnnouncement = false,
  flushContent = false,
  simpleFooter = false,
  shortDemoBanner = false,
  children,
}: PublicLayoutProps) => {
  // The voter has no appearance control and always follows the system.
  useFollowSystemColorMode()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const { CRISP_WEBSITE_ID: crispWebsiteId } = useAppEnv()
  // The nickname is set on `window.$crisp`, which exists only once the chat chunk loads. crisp-sdk-web keeps an existing
  // array as its queue, so it is created here, and only where the chat may load: never without consent.
  useEffect(() => {
    const ensureCrispQueue = () => {
      if (enableChat && crispWebsiteId && getCookieConsent() === 'accepted') window.$crisp ??= []
    }
    ensureCrispQueue()
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, ensureCrispQueue)
    return () => window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, ensureCrispQueue)
  }, [enableChat, crispWebsiteId])
  const normalizedPathname = stripPublicLanguagePrefix(pathname, Object.keys(useLanguagesEnv()))
  const isOrganizationPage = normalizedPathname === '/organization' || normalizedPathname.includes('/organization/')
  const footerBg = isOrganizationPage ? 'footer.bg.muted' : 'footer.bg'
  const showLimitedAnnouncementBanner = !hideAnnouncement && normalizedPathname === Routes.root

  return (
    <Flex position='relative' flexDirection='column' minH='dvh'>
      <DemoBanner short={shortDemoBanner} limited />
      <Box as='header' position='sticky' top='0' w='full' backdropFilter='blur(40px)' zIndex='public-header'>
        <PageContainer w='full'>
          {header ?? (
            <Navbar
              publicLanguageLinks={publicLanguageLinks}
              showDashboardButton={showDashboardButton}
              organizationLogo={organizationLogo}
            />
          )}
        </PageContainer>
      </Box>
      {/* A chat chunk that fails to load must not take the page down. */}
      {enableChat && mounted ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <CrispChat />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      {showLimitedAnnouncementBanner && <AnnouncementBanner limited />}
      <PageContainer asChild>
        <Flex
          flexDirection='column'
          as='main'
          flexGrow={1}
          mt={flushContent ? undefined : { base: '4', lg: '6', xl: '10' }}
          mb={{ base: '20', lg: '32' }}
          w='full'
        >
          {children}
        </Flex>
      </PageContainer>
      {/* The band spans the window; its content keeps to the page column. */}
      <Box
        as='footer'
        w='full'
        bgColor={simpleFooter ? undefined : footerBg}
        backdropFilter={simpleFooter ? undefined : 'blur(40px)'}
      >
        <PageContainer w='full'>
          <Footer simplified={simpleFooter} />
        </PageContainer>
      </Box>
    </Flex>
  )
}

export default PublicLayout
