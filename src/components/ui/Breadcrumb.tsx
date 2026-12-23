import { Box, chakra, Icon, useSlotRecipe } from '@chakra-ui/react'
import { Link as RouterLink } from 'react-router'
import { BackIcon } from '~theme/icons'
import { Breadcrumb as breadcrumbRecipe } from '~theme/recipes/breadcrumb'

export type Crumb = { label: string; to?: string }

export type BreadcrumbProps = {
  /** The navigation's accessible name. */
  label: string
  items: Crumb[]
}

/** The trail over a page title: the crumbs with a path are links, the page's own crumb is the text marked as current. */
export const Breadcrumb = ({ label, items }: BreadcrumbProps) => {
  const styles = useSlotRecipe({ recipe: breadcrumbRecipe })()
  // A page with nothing above it has no trail.
  if (!items.some((item) => item.to)) return null
  const firstLink = items.findIndex((item) => item.to)

  return (
    <Box as='nav' aria-label={label} css={styles.root}>
      <Box as='ol' css={styles.list}>
        {items.map((crumb, index) => (
          <Box as='li' key={`${index}-${crumb.label}`} css={styles.item} data-current={crumb.to ? undefined : ''}>
            {index > 0 && (
              <Box as='span' css={styles.separator} aria-hidden>
                /
              </Box>
            )}
            {crumb.to ? (
              <chakra.a asChild css={styles.link}>
                <RouterLink to={crumb.to}>
                  {index === firstLink && <Icon as={BackIcon} aria-hidden />}
                  <Box as='span' css={styles.label}>
                    {crumb.label}
                  </Box>
                </RouterLink>
              </chakra.a>
            ) : (
              <Box as='span' css={styles.current} aria-current='page'>
                {crumb.label}
              </Box>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
