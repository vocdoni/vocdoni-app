import { Box, useSlotRecipe } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { StatStrip as statStripRecipe } from '~theme/recipes/statStrip'

export type StatStripItem = {
  id: string
  value: ReactNode
  label: ReactNode
  /** A figure of no weight now, such as a zero. */
  muted?: boolean
}

export type StatStripProps = {
  items: StatStripItem[]
  'aria-label'?: string
}

/** Figures joined in one ruled strip, each with its label: two to a row on a phone, one row from `md`. */
export const StatStrip = ({ items, 'aria-label': ariaLabel }: StatStripProps) => {
  const styles = useSlotRecipe({ recipe: statStripRecipe })()
  if (items.length === 0) return null

  return (
    <Box as='dl' aria-label={ariaLabel} css={styles.root}>
      {items.map(({ id, value, label, muted }) => (
        <Box as='div' key={id} css={styles.item} data-muted={muted ? '' : undefined}>
          <Box as='dt' css={styles.label}>
            {label}
          </Box>
          <Box as='dd' css={styles.value}>
            {value}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
