import { Drawer, type DrawerRootProps, Portal } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { CloseButton } from '~components/ui/CloseButton'

export interface SidePanelContentProps {
  title: ReactNode
  description?: ReactNode
  /** The actions, pinned under the body and ruled off from it. */
  footer?: ReactNode
  children?: ReactNode
}

export type SidePanelProps = SidePanelContentProps & Omit<DrawerRootProps, 'children'>

/**
 * A side panel over the list it belongs to, for one thing that is not a row of that list: its title and
 * description on top, the body, and the actions pinned in the footer. Its title names the dialog for screen readers.
 */
export const SidePanel = ({ title, description, footer, children, ...rootProps }: SidePanelProps) => (
  <Drawer.Root size='md' {...rootProps}>
    <Portal>
      <Drawer.Backdrop />
      <Drawer.Positioner>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>{title}</Drawer.Title>
            {description && <Drawer.Description>{description}</Drawer.Description>}
          </Drawer.Header>
          <Drawer.CloseTrigger asChild>
            <CloseButton />
          </Drawer.CloseTrigger>
          <Drawer.Body>{children}</Drawer.Body>
          {footer && <Drawer.Footer>{footer}</Drawer.Footer>}
        </Drawer.Content>
      </Drawer.Positioner>
    </Portal>
  </Drawer.Root>
)
