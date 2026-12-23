import {
  Box,
  Button,
  Card,
  chakra,
  Field,
  Flex,
  Grid,
  Image,
  Input,
  Link,
  Stack,
  Text,
  Textarea,
  useSlotRecipe,
} from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { FormProvider, get, useForm, useFormContext, useWatch, type Path } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ImageUploader } from '~components/Layout/Uploader'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { questionContentEditable, type ProcessMetadata } from '~queries/process-metadata'
import { quantity } from '~utils/numbers'
import { SummaryCardHeader } from '../summary/SummaryCardHeader'
import { SUMMARY_COLUMNS } from '../summary/SummaryHero'
import {
  contentChanges,
  contentLanguages,
  DEFAULT_LANG,
  toContentForm,
  toProcessMetadata,
  type ContentChange,
  type ContentForm,
} from './content-form'

/** A language's name in the organiser's language; `default` is the vote's main language. */
const useLanguageName = () => {
  const { t, i18n } = useTranslation()
  return (lang: string) => {
    if (lang === DEFAULT_LANG) return t('votes.edit_content.lang_default', { defaultValue: 'Main language' })
    try {
      return new Intl.DisplayNames([i18n.language], { type: 'language' }).of(lang) ?? lang
    } catch {
      return lang
    }
  }
}

/** Which language the text fields edit; only shown on a vote that carries more than one. */
const LanguageSwitch = ({
  langs,
  lang,
  onChange,
}: {
  langs: string[]
  lang: string
  onChange: (lang: string) => void
}) => {
  const { t } = useTranslation()
  const name = useLanguageName()
  return (
    <Flex
      gap='2'
      wrap='wrap'
      align='center'
      role='group'
      aria-label={t('votes.edit_content.lang_switch', { defaultValue: 'Language of the texts' })}
    >
      <Text fontSize='sm' color='fg.muted'>
        {t('votes.edit_content.lang_switch', { defaultValue: 'Language of the texts' })}
      </Text>
      {langs.map((code) => (
        <Button
          key={code}
          size='xs'
          variant={code === lang ? 'solid' : 'outline'}
          aria-pressed={code === lang}
          onClick={() => onChange(code)}
        >
          {name(code)}
        </Button>
      ))}
    </Flex>
  )
}

/** The organiser's name of a changed field: "Vote title", "Question 2 · option 3 · image". */
const useChangeLabel = (multilingual: boolean) => {
  const name = useLanguageName()
  const fieldLabel = useFieldLabel()
  return (change: Pick<ContentChange, 'field' | 'question' | 'choice' | 'lang'>) =>
    multilingual && change.lang ? `${fieldLabel(change)} · ${name(change.lang)}` : fieldLabel(change)
}

const useFieldLabel = () => {
  const { t } = useTranslation()
  return ({ field, question, choice }: Pick<ContentChange, 'field' | 'question' | 'choice'>) => {
    switch (field) {
      case 'title':
        return t('votes.edit_content.field.title', { defaultValue: 'Vote title' })
      case 'description':
        return t('votes.edit_content.field.description', { defaultValue: 'Intro text' })
      case 'streamUri':
        return t('votes.edit_content.field.stream_uri', { defaultValue: 'Live video' })
      case 'questionTitle':
        return t('votes.edit_content.field.question_title', { defaultValue: 'Question {{question}} · title', question })
      case 'questionDescription':
        return t('votes.edit_content.field.question_description', {
          defaultValue: 'Question {{question}} · description',
          question,
        })
      case 'choiceTitle':
        return t('votes.edit_content.field.choice_title', {
          defaultValue: 'Question {{question}} · option {{choice}}',
          question,
          choice,
        })
      case 'choiceDescription':
        return t('votes.edit_content.field.choice_description', {
          defaultValue: 'Question {{question}} · option {{choice}} · description',
          question,
          choice,
        })
      case 'choiceImage':
        return t('votes.edit_content.field.choice_image', {
          defaultValue: 'Question {{question}} · option {{choice}} · image',
          question,
          choice,
        })
    }
  }
}

const UndoLink = ({ path, initial }: { path: Path<ContentForm>; initial: string }) => {
  const { t } = useTranslation()
  const { setValue } = useFormContext<ContentForm>()
  return (
    <Link asChild variant='row-action' fontSize='sm'>
      <button type='button' onClick={() => setValue(path, initial, { shouldDirty: true, shouldValidate: true })}>
        {t('votes.edit_content.undo', { defaultValue: 'Undo' })}
      </button>
    </Link>
  )
}

type TextFieldProps = {
  path: Path<ContentForm>
  label: ReactNode
  initial: string
  required?: boolean
  multiline?: boolean
  type?: string
  disabled?: boolean
}

/** One text of the ballot: a changed one is outlined and offers its undo; a title cannot be left empty. */
const TextField = ({ path, label, initial, required, multiline, type, disabled }: TextFieldProps) => {
  const { t } = useTranslation()
  const { register, control, formState } = useFormContext<ContentForm>()
  const value = useWatch({ control, name: path }) as string
  const changed = value !== initial
  const error = get(formState.errors, path) as { message?: string } | undefined
  const props = register(path, {
    validate: required
      ? (next) => !!String(next).trim() || t('votes.edit_content.required', { defaultValue: 'A text is needed.' })
      : undefined,
  })
  const outline = { borderColor: changed ? ('accent.solid' as const) : undefined, 'data-changed': changed || undefined }
  return (
    <Field.Root invalid={!!error} disabled={disabled}>
      <Flex w='full' justify='space-between' align='baseline' gap='3'>
        <Field.Label>{label}</Field.Label>
        {changed && !disabled && <UndoLink path={path} initial={initial} />}
      </Flex>
      {multiline ? (
        <Textarea {...props} {...outline} autoresize rows={3} />
      ) : (
        <Input {...props} {...outline} type={type} />
      )}
      {error?.message && <Field.ErrorText>{error.message}</Field.ErrorText>}
    </Field.Root>
  )
}

const ImageField = ({ path, label, initial }: { path: Path<ContentForm>; label: ReactNode; initial: string }) => {
  const { control } = useFormContext<ContentForm>()
  const value = useWatch({ control, name: path }) as string
  return (
    <Stack gap='1.5'>
      <Flex justify='space-between' align='baseline' gap='3'>
        <Text fontSize='sm' fontWeight='medium'>
          {label}
        </Text>
        {value !== initial && <UndoLink path={path} initial={initial} />}
      </Flex>
      <Box maxW='xs'>
        <ImageUploader name={path} h='32' />
      </Box>
    </Stack>
  )
}

type EditQuestionProps = {
  index: number
  lang: string
  initial: ContentForm['questions'][number]
  question: VotingProcessResponse['questions'][number] | undefined
}

const EditQuestion = ({ index, lang, initial, question }: EditQuestionProps) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  const number = index + 1
  const locked = !!question && !questionContentEditable(question)
  // Options carry a description and an image only where the vote was created with them.
  const extended = initial.choices.some((choice) => choice.description || choice.image)
  const at = `questions.${index}` as const
  return (
    <Card.Root as='li' variant='frame' overflow='hidden'>
      <Stack css={styles.head} gap='4'>
        <Flex gap='3' align='baseline'>
          <chakra.span css={styles.number}>{number}</chakra.span>
          {locked && (
            <Text css={styles.note}>
              {t('votes.edit_content.locked_question', {
                defaultValue: 'This question is closed: its texts can no longer change.',
              })}
            </Text>
          )}
        </Flex>
        <TextField
          key={`${at}.title.${lang}`}
          path={`${at}.title.${lang}`}
          label={t('votes.edit_content.label.question', { defaultValue: 'Question {{number}}', number })}
          initial={initial.title[lang] ?? ''}
          required={lang === DEFAULT_LANG}
          disabled={locked}
        />
        <TextField
          key={`${at}.description.${lang}`}
          path={`${at}.description.${lang}`}
          label={t('votes.edit_content.label.optional_description', { defaultValue: 'Description (optional)' })}
          initial={initial.description[lang] ?? ''}
          multiline
          disabled={locked}
        />
        {initial.choices.map((choice, c) =>
          question?.choices[c]?.blank ? null : (
            <Stack key={c} gap='3' ps={{ base: '0', md: '4' }} borderStartWidth={{ md: 'hairline' }}>
              <TextField
                key={`${at}.choices.${c}.title.${lang}`}
                path={`${at}.choices.${c}.title.${lang}`}
                label={t('votes.edit_content.label.option', { defaultValue: 'Option {{number}}', number: c + 1 })}
                initial={choice.title[lang] ?? ''}
                required={lang === DEFAULT_LANG}
                disabled={locked}
              />
              {extended && !locked && (
                <>
                  <TextField
                    path={`${at}.choices.${c}.description`}
                    label={t('votes.edit_content.label.optional_description', {
                      defaultValue: 'Description (optional)',
                    })}
                    initial={choice.description}
                    multiline
                  />
                  <ImageField
                    path={`${at}.choices.${c}.image`}
                    label={t('votes.edit_content.label.image', { defaultValue: 'Image' })}
                    initial={choice.image}
                  />
                </>
              )}
            </Stack>
          )
        )}
      </Stack>
    </Card.Root>
  )
}

/** "Changes": every field changed so far, by its name, so the organiser sees what the save will touch. */
const ChangesCard = ({ changes, multilingual }: { changes: ContentChange[]; multilingual: boolean }) => {
  const { t } = useTranslation()
  const label = useChangeLabel(multilingual)
  const id = useId()
  return (
    <Card.Root variant='frame' as='section' aria-labelledby={id}>
      <SummaryCardHeader
        id={id}
        title={t('votes.edit_content.changes.title', { defaultValue: 'Changes' })}
        count={changes.length || undefined}
      />
      <Card.Body pt='0'>
        {changes.length ? (
          <Stack as='ul' gap='1.5' fontSize='sm'>
            {changes.map((change) => (
              <li key={change.path}>{label(change)}</li>
            ))}
          </Stack>
        ) : (
          <Text fontSize='sm' color='fg.muted'>
            {t('votes.edit_content.changes.empty', { defaultValue: "You haven't changed anything yet." })}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  )
}

const Shown = ({ value, image }: { value: string; image: boolean }) => {
  const { t } = useTranslation()
  if (!value)
    return (
      <Text as='span' color='fg.subtle'>
        {t('votes.edit_content.empty_value', { defaultValue: '(empty)' })}
      </Text>
    )
  return image ? (
    <Image src={value} alt='' boxSize='16' objectFit='cover' rounded='md' />
  ) : (
    <Text as='span' whiteSpace='pre-wrap' wordBreak='break-word'>
      {value}
    </Text>
  )
}

type ReviewProps = {
  open: boolean
  changes: ContentChange[]
  votes: number
  multilingual: boolean
  onKeepEditing: () => void
  onSave: () => void
}

/** "Review the changes": each change before and after, and a warning once anyone has voted. */
const ReviewDialog = ({ open, changes, votes, multilingual, onKeepEditing, onSave }: ReviewProps) => {
  const { t } = useTranslation()
  const label = useChangeLabel(multilingual)
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={({ open }) => !open && onKeepEditing()}
      tone='primary'
      title={t('votes.edit_content.review_title', { defaultValue: 'Review the changes' })}
      description={t('votes.edit_content.voters_notice', {
        defaultValue: 'Voters will read the new texts once they are saved.',
      })}
      warning={
        votes > 0
          ? t('votes.edit_content.votes_warning', {
              defaultValue_one:
                '{{votes}} member has already voted. Correct mistakes, but do not change the meaning of a question or an option.',
              defaultValue_other:
                '{{votes}} members have already voted. Correct mistakes, but do not change the meaning of a question or an option.',
              count: votes,
              votes: quantity(votes),
            })
          : undefined
      }
      cancelText={t('votes.edit_content.keep_editing', { defaultValue: 'Keep editing' })}
      onCancel={onKeepEditing}
      confirmText={t('votes.edit_content.save', { defaultValue: 'Save the changes' })}
      onConfirm={onSave}
    >
      <Stack as='ul' gap='4' mt='4' maxH='[50vh]' overflowY='auto'>
        {changes.map((change) => {
          const image = change.field === 'choiceImage'
          return (
            <Stack as='li' key={change.path} gap='1' fontSize='sm'>
              <Text fontWeight='semibold'>{label(change)}</Text>
              <Grid templateColumns='auto minmax(0, 1fr)' columnGap='3' rowGap='1'>
                <Text color='fg.muted'>
                  {image
                    ? t('votes.edit_content.image_before', { defaultValue: 'Current image' })
                    : t('votes.edit_content.before', { defaultValue: 'Before' })}
                </Text>
                <Shown value={change.before} image={image} />
                <Text color='fg.muted'>
                  {image
                    ? t('votes.edit_content.image_after', { defaultValue: 'New image' })
                    : t('votes.edit_content.after', { defaultValue: 'Now' })}
                </Text>
                <Shown value={change.after} image={image} />
              </Grid>
            </Stack>
          )
        })}
      </Stack>
    </ConfirmDialog>
  )
}

type BallotEditProps = {
  election: VotingProcessResponse
  stored: ProcessMetadata
  votes: number
  /** The rules card, kept beside the form. */
  aside: ReactNode
  onClose: () => void
  onSave: (metadata: ProcessMetadata, changes: number) => void
}

/**
 * Papereta in edit mode (boards V4VoteEdit and M4VoteEdit): the vote's texts as fields, the changes beside them, and a
 * bar to discard them or review and save. Questions and options are fixed; closed questions keep their texts.
 */
export const BallotEdit = ({ election, stored, votes, aside, onClose, onSave }: BallotEditProps) => {
  const { t } = useTranslation()
  const langs = useMemo(() => contentLanguages(stored), [stored])
  const multilingual = langs.length > 1
  const [lang, setLang] = useState(DEFAULT_LANG)
  const initial = useMemo(() => toContentForm(stored, langs), [stored, langs])
  const methods = useForm<ContentForm>({ defaultValues: initial, mode: 'onChange' })
  const current = useWatch({ control: methods.control }) as ContentForm
  const changes = useMemo(() => contentChanges(initial, { ...initial, ...current }), [initial, current])
  const [reviewing, setReviewing] = useState(false)

  // Only a main-language title is required, so an invalid form is shown in that language.
  const review = methods.handleSubmit(
    () => setReviewing(true),
    () => setLang(DEFAULT_LANG)
  )
  const save = () => {
    setReviewing(false)
    onSave(toProcessMetadata(stored, methods.getValues()), changes.length)
  }

  return (
    <FormProvider {...methods}>
      <chakra.form onSubmit={review} noValidate>
        <Grid
          templateColumns={{ base: 'minmax(0, 1fr)', xl: SUMMARY_COLUMNS }}
          columnGap='6'
          rowGap='4'
          alignItems='start'
        >
          <Stack gap='4' minW='0'>
            <Text color='fg.muted'>
              {t('votes.edit_content.note', {
                defaultValue: 'You can change the texts. Questions and options cannot be added or removed.',
              })}
            </Text>
            {multilingual && <LanguageSwitch langs={langs} lang={lang} onChange={setLang} />}
            <Card.Root variant='frame'>
              <Card.Body gap='4'>
                <TextField
                  key={`title.${lang}`}
                  path={`title.${lang}`}
                  label={t('votes.edit_content.field.title', { defaultValue: 'Vote title' })}
                  initial={initial.title[lang] ?? ''}
                  required={lang === DEFAULT_LANG}
                />
                <TextField
                  key={`description.${lang}`}
                  path={`description.${lang}`}
                  label={t('votes.edit_content.field.description', { defaultValue: 'Intro text' })}
                  initial={initial.description[lang] ?? ''}
                  multiline
                />
                <TextField
                  path='streamUri'
                  label={t('votes.edit_content.field.stream_uri', { defaultValue: 'Live video' })}
                  initial={initial.streamUri}
                  type='url'
                />
              </Card.Body>
            </Card.Root>
            <Stack as='ol' gap='4' aria-label={t('process.questions')}>
              {initial.questions.map((question, index) => (
                <EditQuestion
                  key={index}
                  index={index}
                  lang={lang}
                  initial={question}
                  question={election.questions[index]}
                />
              ))}
            </Stack>
          </Stack>
          <Stack gap='4' minW='0'>
            <ChangesCard changes={changes} multilingual={multilingual} />
            {aside}
          </Stack>
        </Grid>
        <Flex
          position='sticky'
          bottom='0'
          zIndex='sticky'
          mt='4'
          py='3'
          gap='3'
          align='center'
          justify='space-between'
          wrap='wrap'
          bg='bg'
          borderTopWidth='hairline'
          borderColor='border'
        >
          <Text fontSize='sm' color='fg.muted' role='status'>
            {changes.length
              ? t('votes.edit_content.bar.count', {
                  defaultValue_one: '{{count, number}} text changed',
                  defaultValue_other: '{{count, number}} texts changed',
                  count: changes.length,
                })
              : t('votes.edit_content.changes.empty', { defaultValue: "You haven't changed anything yet." })}
          </Text>
          <Flex gap='2'>
            <Button variant='outline' onClick={onClose}>
              {changes.length
                ? t('votes.edit_content.discard', { defaultValue: 'Discard the changes' })
                : t('votes.edit_content.close', { defaultValue: 'Close editing' })}
            </Button>
            <Button type='submit' disabled={!changes.length}>
              {t('votes.edit_content.review', { defaultValue: 'Review and save' })}
            </Button>
          </Flex>
        </Flex>
      </chakra.form>
      <ReviewDialog
        open={reviewing}
        changes={changes}
        votes={votes}
        multilingual={multilingual}
        onKeepEditing={() => setReviewing(false)}
        onSave={save}
      />
    </FormProvider>
  )
}
