import { Box, Portal, Toast, Toaster, createToaster } from '@chakra-ui/react'
import { PropsWithChildren, createContext, useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { reportAppError } from '~utils/app-errors'

type ToastContextValue = ReturnType<typeof createToaster>

const ToastContext = createContext<ToastContextValue | null>(null)

export const ToastProvider = ({ children }: PropsWithChildren) => {
  const { t } = useTranslation()
  const toaster = useMemo(() => createToaster({ placement: 'bottom' }), [])
  return (
    <ToastContext.Provider value={toaster}>
      {children}
      {/* Portalled to body, outside #root: a dialog's inert #root must not swallow the toasts it raises */}
      <Portal>
        <Toaster toaster={toaster}>
          {(toast) => (
            <Toast.Root w='fit' maxW='sm' mx='auto'>
              <Toast.Indicator />
              {/* A column: the description is inline, so without it the action would join its last line */}
              <Box flex='1' display='flex' flexDirection='column'>
                {toast.title ? <Toast.Title>{toast.title}</Toast.Title> : null}
                {toast.description ? <Toast.Description>{toast.description}</Toast.Description> : null}
                {toast.action ? (
                  // Below the text, not beside it: a long message beside the button wraps into a narrow column.
                  // Zag already runs `action.onClick` and dismisses the toast: passing it again ran it twice
                  <Toast.ActionTrigger mt='3' alignSelf='flex-start'>
                    {toast.action.label}
                  </Toast.ActionTrigger>
                ) : null}
              </Box>
              {toast.closable ? <Toast.CloseTrigger aria-label={t('close', { defaultValue: 'Close' })} /> : null}
            </Toast.Root>
          )}
        </Toaster>
      </Portal>
    </ToastContext.Provider>
  )
}

type ToastOptions = Parameters<ToastContextValue['create']>[0]
type ToastOptionsInput = ToastOptions & {
  status?: ToastOptions['type']
  isClosable?: boolean
  duration?: ToastOptions['duration'] | null
  /** `false` for an error toast where nothing in the app failed, such as a lost connection: it is not reported. */
  appFailure?: boolean
}

type ToastFn = ((options: ToastOptionsInput) => ReturnType<ToastContextValue['create']>) & {
  close: (id?: string) => void
  closeAll: () => void
  update: (id: string, options: Partial<ToastOptions>) => void
  isActive: (id?: string) => boolean
}

export const useToast = (): ToastFn => {
  const toaster = useContext(ToastContext)
  if (!toaster) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  const toast = ((options: ToastOptionsInput) => {
    const { status, isClosable, duration, appFailure = true, ...rest } = options
    // Zag throws on a toast without a type, and with no boundary above it the whole page goes blank
    const type = rest.type ?? status ?? 'info'
    if (type === 'error' && appFailure) reportAppError()
    return toaster.create({
      ...rest,
      type,
      closable: rest.closable ?? isClosable,
      duration: duration === null ? Infinity : duration,
    })
  }) as ToastFn
  toast.close = (id?: string) => toaster.dismiss(id)
  toast.closeAll = () => toaster.dismiss()
  toast.update = (id: string, options: Partial<ToastOptions>) => {
    if (options.type === 'error') reportAppError()
    toaster.update(id, options)
  }
  toast.isActive = (id?: string) => Boolean(id && toaster.getVisibleToasts().some((toastItem) => toastItem.id === id))
  return toast
}
