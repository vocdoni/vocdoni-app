import { type ComponentPropsWithoutRef, forwardRef } from 'react'
import { Link as ReactRouterLink, useInRouterContext } from 'react-router'

type RouterAwareLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & {
  to: string
}

export const RouterAwareLink = forwardRef<HTMLAnchorElement, RouterAwareLinkProps>(function RouterAwareLink(
  { to, children, ...props },
  ref
) {
  const inRouterContext = useInRouterContext()

  if (inRouterContext) {
    return (
      <ReactRouterLink ref={ref} to={to} {...props}>
        {children}
      </ReactRouterLink>
    )
  }

  return (
    <a ref={ref} href={to} {...props}>
      {children}
    </a>
  )
})
