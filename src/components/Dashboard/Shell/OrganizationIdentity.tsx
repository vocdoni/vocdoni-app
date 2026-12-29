import { Avatar, HStack, type StackProps, Text, VisuallyHidden } from '@chakra-ui/react'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'

type OrganizationIdentityProps = StackProps & {
  /** Only the tile is drawn; the name stays for assistive technology. */
  collapsed?: boolean
}

/** The selected organization: its logo, or its initial on a tile, and its name. */
export const OrganizationIdentity = ({ collapsed, ...props }: OrganizationIdentityProps) => {
  const { organization } = useSaasAccount()
  const name = organization?.account?.name?.default
  const logo = organization?.account?.avatar

  return (
    <HStack gap='2.5' minW='0' {...props}>
      {name && (
        <>
          <Avatar.Root variant='tile' aria-hidden>
            {logo ? <Avatar.Image src={logo} /> : null}
            <Avatar.Fallback>{name.charAt(0).toUpperCase()}</Avatar.Fallback>
          </Avatar.Root>
          {collapsed ? (
            <VisuallyHidden>{name}</VisuallyHidden>
          ) : (
            <Text as='span' textStyle='identity-name' truncate>
              {name}
            </Text>
          )}
        </>
      )}
    </HStack>
  )
}
