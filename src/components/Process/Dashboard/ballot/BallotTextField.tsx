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
  /** At the end of a field's first line, of a text's with no box, or in the flow under it. */
  at: 'field' | 'text' | 'flow'
}

/** Puts a field's saved value back. */
export const UndoLink = ({ path, initial, label, at }: UndoLinkProps) => {
  const { t } = useTranslation()
  const { setValue, setFocus } = useFormContext<ContentForm>()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const undo = t('votes.edit_content.undo', { defaultValue: 'Undo' })
  return (
    <Link asChild variant='row-action' css={{ field: styles.undo, text: styles.undoText, flow: styles.undoFlow }[at]}>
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
  /** `boxed` and `heading` are fields with a box and their label over it; the rest are typed where voters read them. */
  look: 'heading' | 'boxed' | 'question' | 'context' | 'option' | 'description'
  /** A shorter label to print beside the text, where the place already says of what. */
  caption?: string
  placeholder?: string
  autoFocus?: boolean
  /** A title cannot be left empty. */
  required?: boolean
  /** Keeps line breaks; a title is one line, however long. */
  multiline?: boolean
  rows?: number
  type?: 'url'
  /** In a narrow card: the undo goes under the text, which keeps its width. */
  stacked?: boolean
}

/** One text of the ballot, in its place and size: a field that grows with its text, and its undo once it changes. */
export const BallotTextField = ({
  path,
  label,
  initial,
  look,
  caption,
  placeholder,
  autoFocus,
  required,
  multiline,
  rows = 1,
  type,
  stacked,
}: BallotTextFieldProps) => {
  const { t } = useTranslation()
  const { register, control, formState } = useFormContext<ContentForm>()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const sheet = useSlotRecipe({ key: 'questionSheet' })({ layout: stacked ? 'grid' : 'list' })
  const boxed = look === 'boxed' || look === 'heading'
  const value = useWatch({ control, name: path }) as string
  const changed = value !== initial || undefined
  const error = get(formState.errors, path) as { message?: string } | undefined
  const { onChange, ...field } = register(path, {
    validate: required
      ? (next) => !!String(next).trim() || t('votes.edit_content.required', { defaultValue: 'A text is needed.' })
      : undefined,
  })
  const optional = t('votes.edit_content.optional', { defaultValue: '(optional)' })
  const props = {
    ...field,
    autoFocus,
    placeholder: placeholder ?? (required ? label : optional),
    'aria-label': boxed ? undefined : label,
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
  const typing = { rows, autoresize: true, ...props, ...(multiline ? { onChange } : oneLine) }
  const place = { question: sheet.title, context: sheet.context, description: sheet.description }[look as string]
  return (
    <Field.Root invalid={!!error} css={place}>
      {(boxed || caption) && (
        <Field.Label css={boxed ? styles.label : sheet.descriptionLabel}>{caption ?? label}</Field.Label>
      )}
      <Box css={boxed ? styles.field : styles.inlineField} data-changed={changed} data-stacked={stacked || undefined}>
        {type ? (
          <Input {...props} type={type} onChange={onChange} css={styles.boxedField} />
        ) : boxed ? (
          <Textarea size='line' {...typing} css={look === 'heading' ? styles.headingField : styles.boxedField} />
        ) : (
          <Textarea variant='inline' size='text' {...typing} />
        )}
        {changed && (
          <UndoLink path={path} initial={initial} label={label} at={boxed ? 'field' : stacked ? 'flow' : 'text'} />
        )}
      </Box>
      {error?.message && <Field.ErrorText>{error.message}</Field.ErrorText>}
    </Field.Root>
  )
}
