import { Box, Field, Input, Link, Textarea, useSlotRecipe } from '@chakra-ui/react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { get, useFormContext, useWatch, type Path } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { ContentForm } from './content-form'

type UndoLinkProps = {
  path: Path<ContentForm>
  initial: string
  /** What it undoes, for whoever cannot see where the link is. */
  label: string
  /** Beside a text, not inside a field. */
  inline?: boolean
}

/** Puts a field's saved value back. */
export const UndoLink = ({ path, initial, label, inline }: UndoLinkProps) => {
  const { t } = useTranslation()
  const { setValue, setFocus } = useFormContext<ContentForm>()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const undo = t('votes.edit_content.undo', { defaultValue: 'Undo' })
  return (
    <Link asChild variant='row-action' css={inline ? undefined : styles.undo} fontSize={inline ? 'sm' : undefined}>
      <button
        type='button'
        aria-label={`${undo}: ${label}`}
        onClick={() => {
          setValue(path, initial, { shouldDirty: true, shouldValidate: true })
          // The link goes away with the change, so the focus goes back to the field.
          setFocus(path)
        }}
      >
        {undo}
      </button>
    </Link>
  )
}

type BallotTextFieldProps = {
  path: Path<ContentForm>
  label: string
  /** The value to undo to. */
  initial: string
  look: 'title' | 'option' | 'quiet'
  /** Prints the label over the field; a title or an option is told by its place on the ballot. */
  labelled?: boolean
  /** A shorter label to print instead, where the place already says of what. */
  caption?: string
  autoFocus?: boolean
  /** A title cannot be left empty. */
  required?: boolean
  /** Keeps line breaks; a title is one line, however long. */
  multiline?: boolean
  type?: 'url'
}

/**
 * One text of the ballot, in its place and size: a field that grows with its text. A changed one carries a stripe and
 * its undo.
 */
export const BallotTextField = ({
  path,
  label,
  initial,
  look,
  labelled,
  caption,
  autoFocus,
  required,
  multiline,
  type,
}: BallotTextFieldProps) => {
  const { t } = useTranslation()
  const { register, control, formState } = useFormContext<ContentForm>()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const paper = useSlotRecipe({ key: 'ballotPaper' })()
  const value = useWatch({ control, name: path }) as string
  const changed = value !== initial || undefined
  const error = get(formState.errors, path) as { message?: string } | undefined
  const { onChange, ...field } = register(path, {
    validate: required
      ? (next) => !!String(next).trim() || t('votes.edit_content.required', { defaultValue: 'A text is needed.' })
      : undefined,
  })
  const props = {
    ...field,
    css: { title: styles.titleField, option: styles.optionField, quiet: styles.quietField }[look],
    autoFocus,
    'aria-label': labelled ? undefined : label,
    'data-changed': changed,
  }
  const oneLine = {
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
    },
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      // A pasted text can still bring line breaks.
      if (/[\r\n]/.test(event.target.value)) event.target.value = event.target.value.replace(/\s*[\r\n]+\s*/g, ' ')
      return onChange(event)
    },
  }
  return (
    <Field.Root invalid={!!error}>
      {(labelled || caption) && <Field.Label css={paper.introLabel}>{caption ?? label}</Field.Label>}
      <Box css={styles.field} data-changed={changed}>
        {type ? (
          <Input {...props} type={type} onChange={onChange} />
        ) : (
          <Textarea size='line' rows={1} autoresize {...props} {...(multiline ? { onChange } : oneLine)} />
        )}
        {changed && <UndoLink path={path} initial={initial} label={label} />}
      </Box>
      {error?.message && <Field.ErrorText>{error.message}</Field.ErrorText>}
    </Field.Root>
  )
}
