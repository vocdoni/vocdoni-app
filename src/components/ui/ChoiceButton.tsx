import { Button, type ButtonProps } from '@chakra-ui/react'
import { type ReactNode, useId } from 'react'

export type ChoiceButtonProps = Omit<ButtonProps, 'variant' | 'children'> & {
  /** The answer; it names the button. */
  title: ReactNode
  /** What the answer does; it describes the button. */
  description: ReactNode
}

/** An answer that is a button, with what it does under it: the title names it, the description describes it. */
export const ChoiceButton = ({ title, description, loading, ...props }: ChoiceButtonProps) => {
  const titleId = useId()
  const descriptionId = useId()
  // Chakra hides the children of a loading button, which would blank the answer just picked: the same text stays.
  const text = (
    <span data-part='text'>
      <span data-part='title' id={titleId}>
        {title}
      </span>
      <span data-part='description' id={descriptionId}>
        {description}
      </span>
    </span>
  )

  return (
    <Button
      variant='choice'
      loading={loading}
      loadingText={text}
      spinnerPlacement='end'
      aria-busy={loading || undefined}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      {...props}
    >
      {text}
    </Button>
  )
}
