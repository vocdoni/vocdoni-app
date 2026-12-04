import { Button, Card, Dialog, Icon, Portal, RadioCard, SimpleGrid, Stack, Text } from '@chakra-ui/react'
import type { TFunction } from 'i18next'
import { useId, useState } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import { StatusBadge } from '~components/ui/StatusBadge'
import { useAppEnv } from '~src/app-env'
import { ChevronDownIcon, ViewIcon } from '~theme/icons'
import type { Process } from '../common'

/** The three choices the dialog edits, as the form holds them. */
type VoterLayoutChoices = Pick<Process, 'oneByOne' | 'startPaused' | 'showAllQuestions'>

type SampleState = 'open' | 'voted' | 'closed' | 'waiting'
type Sample = { number: number; state: SampleState; muted: boolean }

// A vote that opens every question at once has three open; one the organizer opens has one voted, one closed, one open
// and one not opened yet. Only the open ones and the voted one show unless every question does.
const samplesOf = ({ oneByOne, startPaused, showAllQuestions }: VoterLayoutChoices): Sample[] => {
  if (!startPaused) {
    if (oneByOne) return [1, 2, 3].map((number) => ({ number, state: 'open', muted: false }))
    // Together, a question closed early stays on screen only when every question is shown.
    const early: Sample[] = [
      { number: 1, state: 'open', muted: false },
      { number: 2, state: 'closed', muted: true },
      { number: 3, state: 'open', muted: false },
    ]
    return showAllQuestions ? early : early.filter((sample) => !sample.muted)
  }
  const all: Sample[] = [
    { number: 1, state: 'voted', muted: false },
    { number: 2, state: 'closed', muted: true },
    { number: 3, state: 'open', muted: false },
    { number: 4, state: 'waiting', muted: true },
  ]
  return showAllQuestions ? all : all.filter((sample) => !sample.muted)
}

// Literal keys, so the extractor sees every one. Question by question and every question shown, not paused, reads as
// one per screen until a cast can leave questions out.
const previewText = (t: TFunction, { oneByOne, startPaused, showAllQuestions }: VoterLayoutChoices): string => {
  if (!startPaused) {
    if (oneByOne) {
      return t('process_create.voter_layout.preview.one_by_one', {
        defaultValue:
          'Voters answer one question per screen and review their answers before voting. They vote on every question at once. Afterwards they see each question with their vote and its receipt.',
      })
    }
    return showAllQuestions
      ? t('process_create.voter_layout.preview.together_all', {
          defaultValue:
            'Voters see every question on one screen and vote on all of them at once. If you close a question early, it stays visible to voters, without voting on it.',
        })
      : t('process_create.voter_layout.preview.together', {
          defaultValue:
            "Voters see every question on one screen and vote on all of them at once. If you close a question early, voters who haven't voted on it no longer see it.",
        })
  }
  if (oneByOne) {
    return showAllQuestions
      ? t('process_create.voter_layout.preview.by_question_all', {
          defaultValue:
            'Voters can browse every question, one per screen, and vote on each one while it is open. Paused and closed questions show their status.',
        })
      : t('process_create.voter_layout.preview.by_question', {
          defaultValue:
            'Voters see the questions you open, one per screen, and vote on each one while it is open. Questions they voted on stay available to review. Paused and closed questions are hidden.',
        })
  }
  return showAllQuestions
    ? t('process_create.voter_layout.preview.by_question_together_all', {
        defaultValue:
          'Voters see every question on one screen and vote on the open ones. Paused and closed questions show their status.',
      })
    : t('process_create.voter_layout.preview.by_question_together', {
        defaultValue:
          'Voters see the questions you open on one screen and vote on them together. Questions they voted on stay visible. Paused and closed questions are hidden.',
      })
}

const sampleTag = (t: TFunction, state: SampleState): string => {
  switch (state) {
    case 'open':
      return t('process_create.voter_layout.preview.open', { defaultValue: 'Open now' })
    case 'voted':
      return t('process_create.voter_layout.preview.voted', { defaultValue: 'Voted' })
    case 'closed':
      return t('process_create.voter_layout.preview.closed', { defaultValue: 'Closed' })
    case 'waiting':
      return t('process_create.voter_layout.preview.waiting', { defaultValue: 'Not opened yet' })
  }
}

/** What voters see with these choices: a schematic of their screen (hidden from assistive tech) and a sentence. */
const VoterLayoutPreview = ({ choices }: { choices: VoterLayoutChoices }) => {
  const { t } = useTranslation()
  const titleId = useId()
  const samples = samplesOf(choices)
  // One per screen shows the first open question; the others are a step away.
  const current = samples.findIndex((sample) => sample.state === 'open')
  const shown = choices.oneByOne ? [samples[current]] : samples

  return (
    <Card.Root variant='sunken' size='sm' gap='3' as='section' aria-labelledby={titleId}>
      <Card.Title id={titleId}>
        {t('process_create.voter_layout.preview.title', { defaultValue: 'What voters see' })}
      </Card.Title>
      <Stack gap='2' aria-hidden>
        {shown.map((sample) => (
          <Card.Root key={sample.number} variant={sample.muted ? 'note' : 'section'} size='sm' gap='1'>
            <StatusBadge colorPalette={sample.state === 'open' || sample.state === 'voted' ? 'success' : 'gray'}>
              {sampleTag(t, sample.state)}
            </StatusBadge>
            <Text textStyle='body-sm'>
              {t('process_create.voter_layout.preview.question', {
                defaultValue: 'Question {{number}}',
                number: sample.number,
              })}
            </Text>
          </Card.Root>
        ))}
        {choices.oneByOne && (
          <Text textStyle='caption' color='fg.muted'>
            {t('process_create.voter_layout.preview.step', {
              defaultValue: 'Question {{current}} of {{total}}',
              current: samples[current].number,
              total: choices.startPaused ? 4 : 3,
            })}
          </Text>
        )}
      </Stack>
      <Text textStyle='body-sm'>{previewText(t, choices)}</Text>
    </Card.Root>
  )
}

type ChoiceOption = { value: string; label: string; help: string }

/** One setting as a question with two option cards: arrow keys move within it, Tab to the next one. */
const ChoiceGroup = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: ChoiceOption[]
  onChange: (value: string) => void
}) => (
  <RadioCard.Root value={value} onValueChange={(details) => details.value && onChange(details.value)}>
    <RadioCard.Label>{label}</RadioCard.Label>
    <SimpleGrid columns={{ base: 1, sm: 2 }} gap='2'>
      {options.map((option) => (
        <RadioCard.Item key={option.value} value={option.value}>
          <RadioCard.ItemHiddenInput />
          <RadioCard.ItemControl>
            <RadioCard.ItemContent>
              <RadioCard.ItemText>{option.label}</RadioCard.ItemText>
              <RadioCard.ItemDescription>{option.help}</RadioCard.ItemDescription>
            </RadioCard.ItemContent>
            <RadioCard.ItemIndicator />
          </RadioCard.ItemControl>
        </RadioCard.Item>
      ))}
    </SimpleGrid>
  </RadioCard.Root>
)

/** The dialog's body: its own copy of the choices, seeded when it opens, written to the form only on Save. */
const VoterLayoutForm = ({ initial, onClose }: { initial: VoterLayoutChoices; onClose: () => void }) => {
  const { t } = useTranslation()
  const { setValue } = useFormContext<Process>()
  const [choices, setChoices] = useState(initial)
  const [previewOpen, setPreviewOpen] = useState(false)
  const set = (next: Partial<VoterLayoutChoices>) => setChoices((current) => ({ ...current, ...next }))
  const save = () => {
    setValue('oneByOne', choices.oneByOne, { shouldDirty: true })
    setValue('startPaused', choices.startPaused, { shouldDirty: true })
    setValue('showAllQuestions', choices.showAllQuestions, { shouldDirty: true })
    onClose()
  }

  return (
    <>
      <DialogHeader title={t('process_create.voter_layout.title', { defaultValue: 'How voters answer' })} />
      <Dialog.Body>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap='6'>
          <Stack gap='6'>
            <ChoiceGroup
              label={t('process_create.voter_layout.layout.label', {
                defaultValue: 'How do voters see the questions?',
              })}
              value={choices.oneByOne ? 'oneByOne' : 'together'}
              onChange={(value) => set({ oneByOne: value === 'oneByOne' })}
              options={[
                {
                  value: 'oneByOne',
                  label: t('process_create.voter_layout.layout.one_by_one', { defaultValue: 'One per screen' }),
                  help: t('process_create.voter_layout.layout.one_by_one_help', {
                    defaultValue: 'Voters answer one question at a time and review their answers before voting.',
                  }),
                },
                {
                  value: 'together',
                  label: t('process_create.voter_layout.layout.together', { defaultValue: 'All on one screen' }),
                  help: t('process_create.voter_layout.layout.together_help', {
                    defaultValue: 'Voters see every question together and vote on all of them at once.',
                  }),
                },
              ]}
            />
            <ChoiceGroup
              label={t('process_create.voter_layout.opening.label', { defaultValue: 'When do questions open?' })}
              value={choices.startPaused ? 'paused' : 'start'}
              onChange={(value) => set({ startPaused: value === 'paused' })}
              options={[
                {
                  value: 'start',
                  label: t('process_create.voter_layout.opening.start', { defaultValue: 'When the vote starts' }),
                  help: t('process_create.voter_layout.opening.start_help', {
                    defaultValue: 'Every question opens at the start and closes when the vote ends.',
                  }),
                },
                {
                  value: 'paused',
                  label: t('process_create.voter_layout.opening.paused', { defaultValue: 'I open them' }),
                  help: t('process_create.voter_layout.opening.paused_help', {
                    defaultValue:
                      "Questions start paused. You open and close them from the vote's page, one by one or in groups.",
                  }),
                },
              ]}
            />
            <ChoiceGroup
              label={t('process_create.voter_layout.visibility.label', {
                defaultValue: 'Which questions do voters see?',
              })}
              value={choices.showAllQuestions ? 'all' : 'open'}
              onChange={(value) => set({ showAllQuestions: value === 'all' })}
              options={[
                {
                  value: 'open',
                  label: t('process_create.voter_layout.visibility.open', { defaultValue: 'Only the open ones' }),
                  help: t('process_create.voter_layout.visibility.open_help', {
                    defaultValue: 'Voters see the questions they can answer now and the ones they already voted on.',
                  }),
                },
                {
                  value: 'all',
                  label: t('process_create.voter_layout.visibility.all', { defaultValue: 'All' }),
                  help: t('process_create.voter_layout.visibility.all_help', {
                    defaultValue:
                      'Voters also see the questions that are paused, not opened yet or closed, without voting on them.',
                  }),
                },
              ]}
            />
          </Stack>
          <Stack gap='3'>
            {/* On phones the preview would sit a screen below the choices, so it folds away behind a toggle there. */}
            <Button
              variant='disclosure'
              size='sm'
              hideFrom='md'
              justifyContent='space-between'
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen((open) => !open)}
            >
              <Icon as={ViewIcon} />
              {previewOpen
                ? t('process_create.voter_layout.preview.hide', { defaultValue: 'Hide preview' })
                : t('process_create.voter_layout.preview.show', { defaultValue: 'Show preview' })}
              <Icon as={ChevronDownIcon} />
            </Button>
            <Stack display={{ base: previewOpen ? 'flex' : 'none', md: 'flex' }}>
              <VoterLayoutPreview choices={choices} />
            </Stack>
          </Stack>
        </SimpleGrid>
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant='ghost' onClick={onClose}>
          {t('actions.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button onClick={save}>{t('process_create.voter_layout.save', { defaultValue: 'Save' })}</Button>
      </Dialog.Footer>
    </>
  )
}

// Literal keys, so the extractor sees every one.
const summaryLines = (t: TFunction, { oneByOne, startPaused, showAllQuestions }: VoterLayoutChoices): string[] => [
  oneByOne
    ? t('process_create.voter_layout.summary.one_by_one', { defaultValue: 'Questions: one per screen' })
    : t('process_create.voter_layout.summary.together', { defaultValue: 'Questions: all on one screen' }),
  startPaused
    ? t('process_create.voter_layout.summary.paused', { defaultValue: 'Opening: you open them' })
    : t('process_create.voter_layout.summary.start', { defaultValue: 'Opening: when the vote starts' }),
  showAllQuestions
    ? t('process_create.voter_layout.summary.all', { defaultValue: 'Visible to voters: every question' })
    : t('process_create.voter_layout.summary.open', { defaultValue: 'Visible to voters: only the open questions' }),
]

/**
 * How voters see the questions, in one card above them: the three choices and an Edit button that opens the dialog.
 * With the flag off only a draft that already made a choice shows it, read-only, so the save keeps what it holds.
 */
export const VoterLayoutCard = () => {
  const { t } = useTranslation()
  const { control, getValues } = useFormContext<Process>()
  const { QUESTION_BY_QUESTION: enabled } = useAppEnv()
  const [open, setOpen] = useState(false)
  const [oneByOne, startPaused, showAllQuestions, draftTogether, draftQuestions] = useWatch({
    control,
    name: ['oneByOne', 'startPaused', 'showAllQuestions', 'draftTogether', 'draftQuestions'],
  })

  if (!enabled && !startPaused && !draftTogether && !draftQuestions) return null

  return (
    <Card.Root variant='section' size='sm' gap='4'>
      <Card.Title>{t('process_create.voter_layout.title', { defaultValue: 'How voters answer' })}</Card.Title>
      <Stack gap='1'>
        {summaryLines(t, { oneByOne, startPaused, showAllQuestions }).map((line) => (
          <Text key={line} textStyle='body-sm'>
            {line}
          </Text>
        ))}
      </Stack>
      {enabled ? (
        <Dialog.Root
          open={open}
          onOpenChange={(details) => setOpen(details.open)}
          size='review'
          scrollBehavior='inside'
          // Mounted only while open: closing it discards the choices it holds, the next opening reads the form again.
          lazyMount
          unmountOnExit
        >
          <Dialog.Trigger asChild>
            {/* data-testid: the e2e create helper opens the dialog here; the card's only other handle is its copy. */}
            <Button variant='outline' size='sm' alignSelf='start' data-testid='voter-layout-edit'>
              {t('process_create.voter_layout.edit', { defaultValue: 'Edit' })}
            </Button>
          </Dialog.Trigger>
          <Portal>
            <Dialog.Backdrop />
            <Dialog.Positioner>
              <Dialog.Content>
                <Dialog.CloseTrigger asChild>
                  <CloseButton />
                </Dialog.CloseTrigger>
                <VoterLayoutForm
                  initial={{
                    oneByOne: getValues('oneByOne'),
                    startPaused: getValues('startPaused'),
                    showAllQuestions: getValues('showAllQuestions'),
                  }}
                  onClose={() => setOpen(false)}
                />
              </Dialog.Content>
            </Dialog.Positioner>
          </Portal>
        </Dialog.Root>
      ) : (
        <Text textStyle='caption' color='fg.muted'>
          {t('process_create.voter_layout.locked', {
            defaultValue: "This draft already has these settings. You can't change them here.",
          })}
        </Text>
      )}
    </Card.Root>
  )
}
