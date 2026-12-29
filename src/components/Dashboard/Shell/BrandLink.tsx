import { Link } from '@chakra-ui/react'
import { Link as RouterLink } from 'react-router'
import { VocdoniLogo } from '~components/Layout/Logo'
import { usePrefetchRoute } from '~src/router/route-prefetch'
import type { ShellNavigation } from './navigation'

/** The Vocdoni logo, which links home: the wordmark, or the symbol alone when `minimal`. */
export const BrandLink = ({ home, minimal = false }: { home: ShellNavigation['home']; minimal?: boolean }) => {
  const prefetch = usePrefetchRoute()

  return (
    <Link asChild variant='unstyled' display='flex' alignItems='center' h='7'>
      <RouterLink
        to={home.to}
        aria-label={home.label}
        onMouseEnter={() => prefetch(home.to)}
        onFocus={() => prefetch(home.to)}
      >
        <VocdoniLogo minimal={minimal} h={minimal ? '5' : '4.5'} w='auto' aria-hidden />
      </RouterLink>
    </Link>
  )
}
