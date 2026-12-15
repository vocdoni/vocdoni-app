import { lazy, use, type ComponentType } from 'react'
import { reloadForStaleChunk } from '~utils/stale-chunk-reload'

// Suspends while the reload replaces the document, instead of flashing and reporting the error page.
const reloading = new Promise<never>(() => {})
// Rendered, not thrown from `lazy`: react-router skips a route's error element while its `lazy` is still set, and a
// hover prefetch never renders this, so the reload happens only on a real navigation.
const failedComponent = (error: unknown) => {
  // A parent re-render before the page unloads must not reach the second, false, reload call and throw.
  let reloaded = false
  const Failed = (): never => {
    reloaded ||= reloadForStaleChunk(error)
    if (reloaded) use(reloading)
    throw error
  }
  return Failed as ComponentType
}

/**
 * A route `lazy` that renders a page's default export with fixed props. The current page stays on screen until the
 * next one loads. One result per call, so routes that share it keep the same component type and the page's state.
 */
export const lazyPage = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>, props?: P) => {
  let loaded: Promise<{ Component: ComponentType }> | undefined
  return () => {
    loaded ??= load().then(({ default: Page }) => ({
      Component: props ? () => <Page {...props} /> : (Page as ComponentType),
    }))
    return loaded.catch((error: unknown) => {
      loaded = undefined
      return { Component: failedComponent(error) }
    })
  }
}

// React.lazy for route elements; it loads only when rendered, so a failed fetch here is a real navigation.
export const lazyElement = <T extends ComponentType<any>>(load: () => Promise<{ default: T }>) =>
  lazy(() => load().catch((error: unknown) => ({ default: failedComponent(error) as T })))
