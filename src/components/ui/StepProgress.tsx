import { Box, Progress, useSlotRecipe } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { StepProgress as stepProgressRecipe } from '~theme/recipes/steps'

export type StepProgressProps = {
  /** "Pregunta 2 de 4", "Pregunta 3 de 4, oberta ara": shown, announced when it changes, and the line's name. */
  label: string
  /** Questions reached, the one on screen included. */
  value: number
  /** Questions in the vote. With one there is no label nor line. */
  total: number
  /** A text action at the label's end ("Summary"), shown with one question too. */
  action?: ReactNode
}

/**
 * The strip's step progress below `lg` (VoterShell `progress`): the label over a 3px line in the vote's colour on the
 * strip's bottom rule, as long as the share of questions reached, and an optional `action` at the label's end.
 */
export const StepProgress = ({ label, value, total, action }: StepProgressProps) => {
  const styles = useSlotRecipe({ recipe: stepProgressRecipe })()
  if (total <= 1) return action ? <Box css={styles.row}>{action}</Box> : null
  const reached = Math.min(Math.max(value, 0), total)
  const text = (
    <Box as='span' css={styles.label} aria-live='polite'>
      {label}
    </Box>
  )
  return (
    <>
      {action ? (
        <Box css={styles.row}>
          {text}
          {action}
        </Box>
      ) : (
        text
      )}
      <Progress.Root
        variant='line'
        value={reached}
        max={total}
        translations={{ value: () => label }}
        css={styles.bar}
        aria-hidden
      >
        <Progress.Track>
          <Progress.Range />
        </Progress.Track>
      </Progress.Root>
    </>
  )
}
