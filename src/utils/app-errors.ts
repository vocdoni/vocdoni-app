// How the app's error surfaces (error toasts, the route error screen) tell whoever offers help, without importing it.
const listeners = new Set<() => void>()

export const reportAppError = () => listeners.forEach((listener) => listener())

export const onAppError = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
