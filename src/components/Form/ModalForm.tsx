import { Button, Dialog, Portal } from '@chakra-ui/react'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import React from 'react'
import { useTranslation } from 'react-i18next'

interface ModalFormContextValue {
  isSubmitting: boolean
  setIsSubmitting: (isSubmitting: boolean) => void
  formRef: React.RefObject<HTMLFormElement>
  onClose: () => void
}

const ModalFormContext = React.createContext<ModalFormContextValue | undefined>(undefined)

export const useModalForm = () => {
  const context = React.useContext(ModalFormContext)
  if (!context) {
    throw new Error('useModalForm must be used within a ModalForm')
  }
  return context
}

interface ModalFormProps {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: React.ReactNode
  submitText?: string
  cancelText?: string
  /** Where focus goes when it closes, when the control that opened it is gone (a menu item). */
  finalFocusEl?: () => HTMLElement | null
}

export const ModalForm = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  submitText,
  cancelText,
  finalFocusEl,
}: ModalFormProps) => {
  const { t } = useTranslation()
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const formRef = React.useRef<HTMLFormElement>(null)

  const contextValue = React.useMemo(
    () => ({
      isSubmitting,
      setIsSubmitting,
      formRef,
      onClose,
    }),
    [isSubmitting, onClose]
  )

  return (
    <ModalFormContext.Provider value={contextValue}>
      <Dialog.Root open={isOpen} onOpenChange={({ open }) => !open && onClose()} finalFocusEl={finalFocusEl}>
        {/* A form inside another form stops the browser's submit event there, before React's root sees it. */}
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.CloseTrigger asChild>
                <CloseButton />
              </Dialog.CloseTrigger>
              <DialogHeader title={title} description={subtitle} />

              <Dialog.Body>{children}</Dialog.Body>

              <Dialog.Footer>
                <Button variant='outline' onClick={onClose}>
                  {cancelText || t('actions.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    formRef.current?.requestSubmit()
                  }}
                  loading={isSubmitting}
                >
                  {submitText || t('actions.save', { defaultValue: 'Save' })}
                </Button>
              </Dialog.Footer>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </ModalFormContext.Provider>
  )
}
