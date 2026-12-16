import { lazy, use, type ComponentType } from 'react'
import { isChunkFetchError, reloadIntoNewBuild } from '~utils/stale-chunk-reload'

// Rendered, not thrown from `lazy`: react-router skips a route's error element while its `lazy` is still set, and a
// hover prefetch never renders this, so the reload happens only on a real navigation.
const failedComponent = (error: unknown) => {
  // One check per failed load: react-router and React.lazy keep this component for every later render, which
  // then throws at once instead of reloading or suspending again.
  let reloading: Promise<void> | undefined
  const Failed = (): never => {
    // Suspends while the build is checked and the reload replaces the document, so the error page does not flash.
    if (isChunkFetchError(error)) use((reloading ??= reloadIntoNewBuild()))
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
