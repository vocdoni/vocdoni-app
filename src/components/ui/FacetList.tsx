import { Box, Button, Card, chakra, Field, Flex, IconButton, Input, Link, useSlotRecipe } from '@chakra-ui/react'
import { type ElementType, type FormEvent, type ReactNode, type Ref, useRef, useState } from 'react'
import { Link as RouterLink } from 'react-router'
import { CheckIcon } from '~theme/icons'
import { FacetList as facetListRecipe } from '~theme/recipes/facetList'
import { quantity } from '~utils/numbers'
import { Tooltip } from './Tooltip'

export type FacetRailProps = { 'aria-label': string; children: ReactNode }

/** The column beside a list that scopes or filters it: sections of rows on a ring, full width below `lg`. */
export const FacetRail = ({ children, ...props }: FacetRailProps) => (
  <Card.Root as='aside' variant='frame' w={{ base: 'full', lg: 'facets' }} flexShrink={0} p='1.5' gap='0.5' {...props}>
    {children}
  </Card.Root>
)

export type FacetSectionProps = { title?: string; action?: ReactNode; children?: ReactNode }

/** Rows under an optional heading; the action (such as the edit toggle) sits beside the heading. */
export const FacetSection = ({ title, action, children }: FacetSectionProps) => {
  const styles = useSlotRecipe({ recipe: facetListRecipe })()
  return (
    <Box as='section' display='flex' flexDirection='column' gap='0.5'>
      {(title || action) && (
        <Box css={styles.header}>
          {title && (
            <Box as='h2' css={styles.heading}>
              {title}
            </Box>
          )}
          {action}
        </Box>
      )}
      {children}
    </Box>
  )
}

export type FacetItemProps = {
  label: string
  count?: number
  selected: boolean
  /** Drawn before the label. */
  icon?: ElementType
  /** `single` marks the row as pressed; `multiple` makes it a checkbox with a mark. */
  mode?: 'single' | 'multiple'
} & (
  | {
      /** A single row with `to` is a link to the page it shows, so it can be opened in a new tab. */
      to: string
      /** Called on click, besides the navigation. */
      onSelect?: () => void
    }
  | { to?: undefined; onSelect: () => void }
)

/** A row that scopes the list: its label, a count and whether it is the one (or one of the ones) chosen. */
export const FacetItem = ({ label, count, selected, onSelect, icon: Icon, mode = 'single', to }: FacetItemProps) => {
  const styles = useSlotRecipe({ recipe: facetListRecipe })()
  // The shared checkbox's box, drawn here: Chakra's Root is a label, which cannot wrap a button.
  const checkboxStyles = useSlotRecipe({ key: 'checkbox' })({ size: 'md', variant: 'solid' })
  const content = (
    <>
      {mode === 'multiple' && (
        <Box as='span' css={checkboxStyles.control} data-state={selected ? 'checked' : 'unchecked'}>
          {selected && <CheckIcon />}
        </Box>
      )}
      {Icon && (
        <Box as='span' css={styles.itemIcon}>
          <Icon />
        </Box>
      )}
      <Box as='span' css={styles.itemLabel}>
        {label}
      </Box>
      {count !== undefined && (
        <Box as='span' css={styles.itemCount}>
          {quantity(count)}
        </Box>
      )}
    </>
  )

  if (mode === 'multiple') {
    return (
      <chakra.button type='button' role='checkbox' aria-checked={selected} css={styles.item} onClick={onSelect}>
        {content}
      </chakra.button>
    )
  }

  if (to) {
    return (
      <chakra.a asChild css={styles.item}>
        <RouterLink to={to} aria-current={selected ? 'page' : undefined} onClick={onSelect}>
          {content}
        </RouterLink>
      </chakra.a>
    )
  }

  return (
    <chakra.button type='button' aria-pressed={selected} css={styles.item} onClick={onSelect}>
      {content}
    </chakra.button>
  )
}

// `ref` lets the caller return focus to the action once the row's form closes.
export type FacetEditAction = {
  label: string
  icon: ElementType
  onClick: () => void
  disabled?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** A row in edit mode: its label and an icon button per action, each named and explained by a tooltip. */
export const FacetEditRow = ({ label, actions }: { label: string; actions: FacetEditAction[] }) => {
  const styles = useSlotRecipe({ recipe: facetListRecipe })()
  return (
    <Box css={styles.editRow}>
      <Box as='span' css={styles.itemLabel}>
        {label}
      </Box>
      {actions.map(({ label: actionLabel, icon: Icon, onClick, disabled, ref }) => (
        <Tooltip key={actionLabel} content={actionLabel} showArrow>
          <IconButton
            ref={ref}
            variant='ghost'
            size='xs'
            aria-label={actionLabel}
            disabled={disabled}
            onClick={onClick}
          >
            <Icon />
          </IconButton>
        </Tooltip>
      ))}
    </Box>
  )
}

/** The boxed form that replaces a row in edit mode (a name field and its buttons). */
export const FacetEditBox = ({ children }: { children: ReactNode }) => {
  const styles = useSlotRecipe({ recipe: facetListRecipe })()
  return <Box css={styles.editBox}>{children}</Box>
}

/** A quiet line under a section's rows: what the list shows, or what to do next. */
export const FacetHint = ({ children }: { children: ReactNode }) => {
  const styles = useSlotRecipe({ recipe: facetListRecipe })()
  return <Box css={styles.hint}>{children}</Box>
}

export type FacetActionProps = { children: ReactNode; onClick: () => void; ref?: Ref<HTMLButtonElement> }

/** A text action under a section's rows, lined up with them: the toggle of the section's edit mode. */
export const FacetAction = ({ children, onClick, ref }: FacetActionProps) => (
  <Link asChild variant='row-action' alignSelf='flex-start' mx='2' mt='1' mb='1.5'>
    <button ref={ref} type='button' onClick={onClick}>
      {children}
    </button>
  </Link>
)

export type FacetCreateProps = {
  /** The input's accessible name. */
  label: string
  placeholder: string
  submitLabel: string
  /** The message for a name the caller refuses, shown once the form is submitted with it. */
  validate?: (name: string) => string | undefined
  /** Resolves true once the item exists, which clears the input. A refusal is shown by the caller. */
  onCreate: (name: string) => Promise<boolean>
}

export type FacetActionProps = { children: ReactNode; onClick: () => void; ref?: Ref<HTMLButtonElement> }

/** A text action under a section's rows, lined up with them: the toggle of the section's edit mode. */
export const FacetAction = ({ children, onClick, ref }: FacetActionProps) => (
  <Link asChild variant='row-action' alignSelf='flex-start' mx='2' mt='1' mb='1.5'>
    <button ref={ref} type='button' onClick={onClick}>
      {children}
    </button>
  </Link>
)

/** A name field and its button under a list, to add an item to it. Enter submits. */
export const FacetCreate = ({ label, placeholder, submitLabel, validate, onCreate }: FacetCreateProps) => {
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()
  const [pending, setPending] = useState(false)
  // A ref, not the state: a second Enter can arrive before React re-renders with the pending state.
  const inFlight = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    const problem = validate?.(name)
    setMessage(problem)
    if (problem) return
    inFlight.current = true
    setPending(true)
    const created = await onCreate(name)
    inFlight.current = false
    setPending(false)
    if (created) {
      setName('')
      setMessage(undefined)
      // The button was disabled while pending, which dropped focus from it.
      inputRef.current?.focus()
    }
  }

  return (
    <Box as='form' onSubmit={submit} px='2' pt='1'>
      <Field.Root invalid={!!message}>
        <Flex gap='1.5' w='full'>
          <Input
            ref={inputRef}
            size='compact'
            flex='1'
            minW='0'
            aria-label={label}
            placeholder={placeholder}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setMessage(undefined)
            }}
          />
          <Button type='submit' size='sm' variant='outline' loading={pending}>
            {submitLabel}
          </Button>
        </Flex>
        {message && <Field.ErrorText>{message}</Field.ErrorText>}
      </Field.Root>
    </Box>
  )
}
