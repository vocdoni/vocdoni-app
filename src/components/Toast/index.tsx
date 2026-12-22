import { Box, Portal, Toast, Toaster, createToaster } from '@chakra-ui/react'
import { PropsWithChildren, createContext, useContext, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

type ToastContextValue = ReturnType<typeof createToaster>

const ToastContext = createContext<ToastContextValue | null>(null)

export const ToastProvider = ({ children }: PropsWithChildren) => {
  const { t } = useTranslation()
  const toaster = useMemo(() => createToaster({ placement: 'bottom', pauseOnPageIdle: true }), [])

  // @zag-js/toast 1.31 dispatches unhandled PAUSE_ALL/RESUME_ALL events on visibilitychange,
  // so pause and resume the store directly while the tab is hidden.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') toaster.pause()
      else toaster.resume()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [toaster])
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
    const { status, isClosable, duration, ...rest } = options
    return toaster.create({
      ...rest,
      type: rest.type ?? status ?? 'info',
      closable: rest.closable ?? isClosable,
      duration: duration === null ? Infinity : duration,
    })
  }) as ToastFn
  toast.close = (id?: string) => toaster.dismiss(id)
  toast.closeAll = () => toaster.dismiss()
  toast.update = (id: string, options: Partial<ToastOptions>) => toaster.update(id, options)
  toast.isActive = (id?: string) => Boolean(id && toaster.getVisibleToasts().some((toastItem) => toastItem.id === id))
  return toast
}
