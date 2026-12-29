import { Avatar } from '@chakra-ui/react'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'

/** The name and logo of the selected organization. */
export const useOrganizationIdentity = () => {
  const { organization } = useSaasAccount()
  return { name: organization?.account?.name?.default, logo: organization?.account?.avatar }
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
