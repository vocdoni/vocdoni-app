import { chakra, type HTMLChakraProps, Image } from '@chakra-ui/react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RouterAwareLink } from '~components/RouterAwareLink'
import type { HeaderOrganizationLogo } from '~src/pages/shared/headerOrganizationLogo'
import { LOGO_PATHS } from './logo-paths'

type LogoProps = {
  /**
   * Organization logo to show instead of the Vocdoni logo, from the process brand (see `resolveProcessBrand`).
   * Unset, or an image that fails to load, keeps the Vocdoni logo.
   */
  organization?: HeaderOrganizationLogo
}

const Logo = ({ organization }: LogoProps) => {
  const { t } = useTranslation()
  // The src is server-rendered, so a broken URL only shows up on the client:
  // fall back to the Vocdoni logo rather than leaving a broken image behind.
  // Remembering *which* src failed (rather than a boolean plus an effect to
  // reset it) means a different logo is retried on the spot, with no frame of
  // Vocdoni logo in between.
  const [failedSrc, setFailedSrc] = useState<string>()
  const src = organization?.src

  // The <img> ships in the server-rendered markup, so a broken URL can fail
  // before React hydrates — that error event happens with no listener attached
  // and is lost, leaving a broken image in the header forever. Re-check on
  // mount: a completed image with no intrinsic width either failed or is a
  // viewBox-only SVG (which also reports 0), and those cannot be told apart, so
  // replay the load instead of guessing. A genuinely broken URL fails again,
  // this time through onError.
  const replayLoadIfAlreadySettled = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth === 0) {
      node.setAttribute('src', node.src)
    }
  }, [])

  return (
    <RouterAwareLink to='/'>
      {organization && src !== failedSrc ? (
        <Image
          ref={replayLoadIfAlreadySettled}
          src={organization.src}
          alt={
            organization.name
              ? t('alt.images.org_logo', { defaultValue: '{{org}} logo', org: organization.name })
              : t('alt.images.organization_logo', { defaultValue: 'Organization logo' })
          }
          h={{ base: '8', lg: '10' }}
          maxW={{ base: '[140px]', lg: '[180px]' }}
          objectFit='contain'
          // Many organisation logos are dark artwork on a transparent background and vanish on the
          // dark header, so dark mode puts them on the same light tile the auth screens use.
          // content-box keeps the artwork at h/maxW: the tile's padding and border grow outside them.
          _dark={{
            bgColor: 'auth.logo.tile.bg',
            border: 'sm',
            borderColor: 'auth.logo.tile.border',
            borderRadius: 'md',
            p: '1',
            boxSizing: 'content-box',
          }}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <>
          {/* 125px / 40px wide keeps the header height stable. */}
          <VocdoniLogo role='img' aria-label={t('vocdoni_logo')} w='wordmark' display={{ base: 'none', lg: 'block' }} />
          <VocdoniLogo
            minimal
            role='img'
            aria-label={t('vocdoni_logo')}
            w='10'
            display={{ base: 'block', lg: 'none' }}
          />
        </>
      )}
    </RouterAwareLink>
  )
}

interface VocdoniLogoProps extends HTMLChakraProps<'svg'> {
  minimal?: boolean
}

// A literal `color` next to a spread of all the style props overflows TypeScript (TS2590), so it is typed once and spread.
const svgStyle: HTMLChakraProps<'svg'> = { fill: '[none]', color: 'logo.fg', xmlns: 'http://www.w3.org/2000/svg' }

export const VocdoniLogo = ({ minimal = false, ...props }: VocdoniLogoProps) => {
  // Adjust viewBox depending on whether minimal is true or false
  const viewBox = minimal ? '0 0 251.37 215' : '0 0 1000 215'

  return (
    <chakra.svg viewBox={viewBox} {...svgStyle} {...props}>
      <path d={LOGO_PATHS.markLower} fill='currentColor' id='path-logo-lower' />
      <path d={LOGO_PATHS.markUpper} fill='currentColor' id='path-logo-upper' />
      {!minimal && (
        <g id='text'>
          <path d={LOGO_PATHS.v} fill='currentColor' id='path-v' />
          <path d={LOGO_PATHS.o} fill='currentColor' id='path-o' />
          <path d={LOGO_PATHS.c} fill='currentColor' id='path-c' />
          <path d={LOGO_PATHS.d} fill='currentColor' id='path-d' />
          <path d={LOGO_PATHS.secondO} fill='currentColor' id='path-o' />
          <path d={LOGO_PATHS.n} fill='currentColor' id='path-n' />
          <path d={LOGO_PATHS.i} fill='currentColor' id='path-i' />
          <path d={LOGO_PATHS.iDot} fill='currentColor' id='path-i-dot' />
        </g>
      )}
    </chakra.svg>
  )
}

export default Logo
