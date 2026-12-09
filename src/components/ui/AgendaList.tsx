import { Box, useSlotRecipe, type BoxProps } from '@chakra-ui/react'
import { useId, type ReactNode } from 'react'
import { AgendaList as agendaListRecipe } from '~theme/recipes/voterLists'

export type AgendaListItem = {
  id: string
  /** "1", "2"… */
  number: string
  title: ReactNode
}

export type AgendaListProps = {
  /** The list's label and accessible name: "Preguntes a votar". */
  label: string
  items: AgendaListItem[]
} & Omit<BoxProps, 'css'>

/** The questions of a vote as a ruled list, on identify. */
export const AgendaList = ({ label, items, ...props }: AgendaListProps) => {
  const styles = useSlotRecipe({ recipe: agendaListRecipe })()
  const labelId = useId()
  return (
    <Box css={styles.root} {...props}>
      <Box as='span' id={labelId} css={styles.label}>
        {label}
      </Box>
      <Box as='ol' role='list' css={styles.list} aria-labelledby={labelId}>
        {items.map((item) => (
          <Box as='li' key={item.id} css={styles.item}>
            <Box as='span' css={styles.number} aria-hidden>
              {item.number}
            </Box>
            <Box as='span' css={styles.body}>
              <span>{item.title}</span>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
