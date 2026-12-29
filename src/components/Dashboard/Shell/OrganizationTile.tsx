import { Avatar, Skeleton, type SkeletonProps } from '@chakra-ui/react'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'
import { useAuth } from '~components/Auth/useAuth'

/** The name and logo of the selected organization. As in the list, a name that cannot be read is the address. */
export const useOrganizationIdentity = () => {
  const { isAuthLoading } = useAuth()
  const { organization, isLoading } = useSaasAccount()
  if (isAuthLoading || isLoading) return { isLoading: true }
  return {
    isLoading: false,
    name: organization?.account?.name?.default || organization?.address,
    logo: organization?.account?.avatar,
  }
}

type OrganizationTileProps = {
  name: string
  logo?: string
  /** `tile` on the switcher's button, `tile-list` in its list. */
  variant?: 'tile' | 'tile-list'
}

/** An organization's mark: its logo, or its initial. */
export const OrganizationTile = ({ name, logo, variant = 'tile' }: OrganizationTileProps) => (
  <Avatar.Root variant={variant} aria-hidden>
    {logo ? <Avatar.Image src={logo} /> : null}
    <Avatar.Fallback>{name.charAt(0).toUpperCase()}</Avatar.Fallback>
  </Avatar.Root>
)

/** Where the switcher's tile goes, while the organization loads. */
export const TilePlaceholder = () => <Skeleton boxSize='tile' borderRadius='sm' flexShrink={0} aria-hidden />

/** A word on its way: as tall as the line it stands in, so nothing moves when the text arrives. */
export const WordPlaceholder = (props: Pick<SkeletonProps, 'w'>) => (
  <Skeleton as='span' display='inline-block' verticalAlign='middle' h='2.5' maxW='full' aria-hidden {...props} />
)
