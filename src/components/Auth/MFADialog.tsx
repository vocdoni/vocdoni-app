import { Dialog, Portal } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'

type MFADialogProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  // Off for a dialog that must end through its own button (recovery codes shown once).
  dismissible?: boolean
}

// The dialogs of the second-factor flows: their forms carry their own buttons, so the footer is optional.
export const MFADialog = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
}: MFADialogProps) => (
  <Dialog.Root
    open={open}
    onOpenChange={({ open }) => !open && onClose()}
    closeOnInteractOutside={dismissible}
    closeOnEscape={dismissible}
  >
    <Portal>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content>
          {dismissible && (
            <Dialog.CloseTrigger asChild>
              <CloseButton />
            </Dialog.CloseTrigger>
          )}
          <DialogHeader title={title} description={description} />
          <Dialog.Body>{children}</Dialog.Body>
          {footer && <Dialog.Footer>{footer}</Dialog.Footer>}
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  </Dialog.Root>
)
