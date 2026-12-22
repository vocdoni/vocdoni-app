import { Box, chakra, Icon, useSlotRecipe } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { CheckIcon } from '~theme/icons'
import { StepRail as stepRailRecipe } from '~theme/recipes/steps'

export type StepRailState = 'pending' | 'now' | 'done' | 'skipped' | 'more'

export type StepRailItem = {
  id: string
  /** The badge's figure: "1", "2"… A done step shows a tick instead. */
  number: string
  title: ReactNode
  state: StepRailState
  /** The answer ("Sí") or the question's state ("Tancada", "Oberta ara") under the title. */
  detail?: ReactNode
  /** Makes the row a button that goes to that step. */
  onSelect?: () => void
  /** The step on screen (`aria-current`); `state: 'now'` only says it is open now. */
  current?: boolean
}

export type StepRailProps = {
  items: StepRailItem[]
}

/** The voter's numbered agenda (from `lg`, inside VoterShell's rail): to come, now, done, skipped (closed without the
 * voter's vote) and a fold row; the step on screen carries `aria-current`. */
export const StepRail = ({ items }: StepRailProps) => {
  const styles = useSlotRecipe({ recipe: stepRailRecipe })()
  const onScreen = items.some((item) => item.current)
  return (
    <Box as='ol' role='list' css={styles.root}>
      {items.map((item) => {
        // An open step that is not the one on screen: only the step on screen reads strongly.
        const aside = item.state === 'now' && onScreen && !item.current ? '' : undefined
        const content = (
          <>
            <Box as='span' css={styles.badge} data-state={item.state} data-aside={aside} aria-hidden>
              {item.state === 'done' ? <Icon as={CheckIcon} css={styles.tick} /> : item.number}
            </Box>
            <Box as='span' css={styles.title}>
              {item.title}
            </Box>
            {item.detail && (
              <Box as='span' css={styles.detail} data-state={item.state}>
                {item.detail}
              </Box>
            )}
          </>
        )
        const current = item.current ? 'step' : undefined
        return (
          <Box as='li' key={item.id} css={styles.item}>
            {item.onSelect ? (
              <chakra.button
                type='button'
                css={styles.row}
                data-state={item.state}
                data-aside={aside}
                aria-current={current}
                onClick={item.onSelect}
              >
                {content}
              </chakra.button>
            ) : (
              <Box css={styles.row} data-state={item.state} data-aside={aside} aria-current={current}>
                {content}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}
