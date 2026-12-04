import {
  AccordionItem,
  AccordionItemContent,
  AccordionItemIndicator,
  AccordionItemTrigger,
  AccordionRoot,
  Box,
  Button,
  Card,
  Dialog,
  Grid,
  HStack,
  Icon,
  Portal,
  SegmentGroup,
  Stack,
  Text,
} from '@chakra-ui/react'
import type { TFunction } from 'i18next'
import { type ReactNode, useId, useState } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import { type Fact, FactList } from '~components/ui/FactList'
import { SectionHeader } from '~components/ui/SectionHeader'
import { StatusBadge } from '~components/ui/StatusBadge'
import { useAppEnv } from '~src/app-env'
import { ChevronDownIcon, HideIcon, ViewIcon } from '~theme/icons'
import type { Process } from '../common'

/** The three choices the dialog edits, as the form holds them. */
type VoterLayoutChoices = Pick<Process, 'oneByOne' | 'startPaused' | 'showAllQuestions'>

type SampleState = 'open' | 'voted' | 'closed' | 'waiting'
// `muted`: not open now. `hidden`: not shown to voters at all (a muted question they did not vote on, unless every
// question is shown).
type Sample = { number: number; state: SampleState; muted: boolean; hidden: boolean }

const sampleOf = (number: number, state: SampleState, showAllQuestions: boolean): Sample => {
  const muted = state === 'closed' || state === 'waiting'
  return { number, state, muted, hidden: muted && !showAllQuestions }
}

// A vote that opens every question at once has three open (together, one is closed early to show what that does); one
// the organizer opens has one voted, one closed, one open and one not opened yet.
const samplesOf = ({ oneByOne, startPaused, showAllQuestions }: VoterLayoutChoices): Sample[] => {
  if (!startPaused) {
    if (oneByOne) return [1, 2, 3].map((number) => sampleOf(number, 'open', showAllQuestions))
    return [
      sampleOf(1, 'open', showAllQuestions),
      sampleOf(2, 'closed', showAllQuestions),
      sampleOf(3, 'open', showAllQuestions),
    ]
  }
  return [
    sampleOf(1, 'voted', showAllQuestions),
    sampleOf(2, 'closed', showAllQuestions),
    sampleOf(3, 'open', showAllQuestions),
    sampleOf(4, 'waiting', showAllQuestions),
  ]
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

/**
 * Shows one of several variants in a cell as tall as the tallest, so switching between them never moves what is below
 * (the dialog does not grow and shrink as the choices change). The others stay in place, invisible and out of the
 * accessibility tree, marked `data-inactive`.
 */
const Reserve = ({ active, children }: { active: number; children: ReactNode[] }) => (
  <Grid>
    {children.map((child, index) => (
      <Box
        key={index}
        gridArea='1 / 1'
        {...(index === active ? {} : { visibility: 'hidden', 'aria-hidden': true, 'data-inactive': '' })}
      >
        {child}
      </Box>
    ))}
  </Grid>
)

const COMBINATIONS: VoterLayoutChoices[] = [false, true].flatMap((oneByOne) =>
  [false, true].flatMap((startPaused) =>
    [false, true].map((showAllQuestions) => ({ oneByOne, startPaused, showAllQuestions }))
  )
)
// The schematic with the most rows: every question of a vote the organizer opens, all on one screen.
const TALLEST: VoterLayoutChoices = { oneByOne: false, startPaused: true, showAllQuestions: true }

const sameChoices = (a: VoterLayoutChoices, b: VoterLayoutChoices) =>
  a.oneByOne === b.oneByOne && a.startPaused === b.startPaused && a.showAllQuestions === b.showAllQuestions

/** The voter's screen as a sketch, hidden from assistive tech. */
const PreviewSchematic = ({ choices }: { choices: VoterLayoutChoices }) => {
  const { t } = useTranslation()
  const samples = samplesOf(choices)
  // One per screen shows the first open question; the others are a step away.
  const current = samples.findIndex((sample) => sample.state === 'open')
  const shown = choices.oneByOne ? [samples[current]] : samples

  return (
    <Stack gap='2' aria-hidden>
      {shown.map((sample) => (
        <Card.Root key={sample.number} variant={sample.muted ? 'note' : 'section'} size='sm' gap='1'>
          {sample.hidden ? (
            <HStack gap='1.5' color='fg.muted'>
              <Icon as={HideIcon} />
              <Text textStyle='caption'>
                {t('process_create.voter_layout.preview.hidden', { defaultValue: 'Hidden from voters' })}
              </Text>
            </HStack>
          ) : (
            <StatusBadge colorPalette={sample.state === 'open' || sample.state === 'voted' ? 'success' : 'gray'}>
              {sampleTag(t, sample.state)}
            </StatusBadge>
          )}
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
            total: samples.length,
          })}
        </Text>
      )}
    </Stack>
  )
}

/**
 * What voters see with these choices: the sentence, then a schematic of their screen. A question they do not see stays
 * in the schematic, marked as hidden, so a missing number is never a mystery. The sentence and the schematic keep the
 * room of the longest one, so the card never changes height.
 */
const VoterLayoutPreview = ({ choices }: { choices: VoterLayoutChoices }) => {
  const { t } = useTranslation()
  const titleId = useId()

  return (
    <Card.Root variant='sunken' size='sm' gap='3' as='section' aria-labelledby={titleId}>
      <Card.Title id={titleId}>
        {t('process_create.voter_layout.preview.title', { defaultValue: 'What voters see' })}
      </Card.Title>
      <Reserve active={COMBINATIONS.findIndex((combination) => sameChoices(combination, choices))}>
        {COMBINATIONS.map((combination) => (
          <Text key={JSON.stringify(combination)} textStyle='body-sm'>
            {previewText(t, combination)}
          </Text>
        ))}
      </Reserve>
      <Reserve active={0}>
        {[<PreviewSchematic key='shown' choices={choices} />, <PreviewSchematic key='room' choices={TALLEST} />]}
      </Reserve>
      <Text textStyle='caption' color='fg.muted'>
        {t('process_create.voter_layout.preview.example', { defaultValue: 'An example with sample questions' })}
      </Text>
    </Card.Root>
  )
}

type ChoiceOption = { value: string; label: string; help: string }

/**
 * One setting as a question over two short segments, and one line under them that explains the segment chosen. The
 * long wording lives in that line, so each question stays as small as its answer. Arrow keys move within it, Tab goes
 * to the next one. `labelRoom` and `helpRoom` are the wordings of a variant of this question that is not shown now: they
 * keep their room, so switching variants does not move what follows.
 */
const ChoiceGroup = ({
  label,
  value,
  options,
  onChange,
  labelRoom = [],
  helpRoom = [],
}: {
  label: string
  value: string
  options: ChoiceOption[]
  onChange: (value: string) => void
  labelRoom?: string[]
  helpRoom?: string[]
}) => {
  const labelId = useId()
  const helpId = useId()
  const chosen = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )

  return (
    <Stack gap='2'>
      <Reserve active={0}>
        {[label, ...labelRoom].map((text, index) => (
          <Text key={text} id={index === 0 ? labelId : undefined} textStyle='label'>
            {text}
          </Text>
        ))}
      </Reserve>
      <SegmentGroup.Root
        value={value}
        onValueChange={(details) => details.value && onChange(details.value)}
        aria-labelledby={labelId}
        aria-describedby={helpId}
        alignSelf='start'
      >
        <SegmentGroup.Indicator />
        <SegmentGroup.Items
          items={options.map(({ value: itemValue, label: itemLabel }) => ({ value: itemValue, label: itemLabel }))}
        />
      </SegmentGroup.Root>
      <Reserve active={chosen}>
        {[...options.map((option) => option.help), ...helpRoom].map((text, index) => (
          <Text
            key={`${index}-${text}`}
            id={index === chosen ? helpId : undefined}
            textStyle='body-sm'
            color='fg.muted'
          >
            {text}
          </Text>
        ))}
      </Reserve>
    </Stack>
  )
}

/**
 * The third question, worded for what it changes. With questions the organizer opens it is whether voters see the ones
 * that are not open. With every question open from the start it is only whether one closed early stays visible. One per
 * screen with every question open has no such choice yet (a cast cannot leave questions out), so it is not asked: it
 * stays in place, invisible, so the dialog does not change height when the layout changes (on a phone the dialog fills
 * the screen, so there it takes no room).
 */
const VisibilityGroup = ({
  choices,
  onChange,
}: {
  choices: VoterLayoutChoices
  onChange: (showAllQuestions: boolean) => void
}) => {
  const { t } = useTranslation()
  const asked = choices.startPaused || !choices.oneByOne

  const paused = {
    label: t('process_create.voter_layout.visibility.label', {
      defaultValue: "Do voters see questions that aren't open?",
    }),
    no: t('process_create.voter_layout.visibility.open_help', {
      defaultValue: 'Voters see the questions they can answer now and the ones they already voted on.',
    }),
    yes: t('process_create.voter_layout.visibility.all_help', {
      defaultValue: 'Voters also see the questions that are paused, not opened yet or closed, without voting on them.',
    }),
  }
  const closed = {
    label: t('process_create.voter_layout.visibility.closed_label', {
      defaultValue: 'If a question closes, do voters still see it?',
    }),
    no: t('process_create.voter_layout.visibility.closed_hide_help', {
      defaultValue: "Voters who haven't voted on it no longer see it.",
    }),
    yes: t('process_create.voter_layout.visibility.closed_keep_help', {
      defaultValue: 'They see it as closed, without voting on it.',
    }),
  }
  const shown = choices.startPaused ? paused : closed
  const other = choices.startPaused ? closed : paused

  const group = (
    <ChoiceGroup
      label={shown.label}
      labelRoom={[other.label]}
      helpRoom={[other.no, other.yes]}
      value={choices.showAllQuestions ? 'all' : 'open'}
      onChange={(next) => onChange(next === 'all')}
      options={[
        { value: 'open', label: t('process_create.voter_layout.no', { defaultValue: 'No' }), help: shown.no },
        { value: 'all', label: t('process_create.voter_layout.yes', { defaultValue: 'Yes' }), help: shown.yes },
      ]}
    />
  )
  if (asked) return group
  return (
    <Box visibility='hidden' display={{ base: 'none', md: 'block' }} aria-hidden data-inactive=''>
      {group}
    </Box>
  )
}

/** The dialog's body: its own copy of the choices, seeded when it opens, written to the form only on Save. */
const VoterLayoutForm = ({ initial, onClose }: { initial: VoterLayoutChoices; onClose: () => void }) => {
  const { t } = useTranslation()
  const { setValue } = useFormContext<Process>()
  const [choices, setChoices] = useState(initial)
  const [previewOpen, setPreviewOpen] = useState(false)
  const set = (next: Partial<VoterLayoutChoices>) => setChoices((current) => ({ ...current, ...next }))
  const save = () => {
    // A choice the screen did not ask is not stored, so it cannot switch on later by surprise.
    const asked = choices.startPaused || !choices.oneByOne
    setValue('oneByOne', choices.oneByOne, { shouldDirty: true })
    setValue('startPaused', choices.startPaused, { shouldDirty: true })
    setValue('showAllQuestions', asked && choices.showAllQuestions, { shouldDirty: true })
    onClose()
  }

  return (
    <>
      <DialogHeader
        px='6'
        pt='5'
        pb='4'
        pe='12'
        borderBottomWidth='hairline'
        gap='0.5'
        title={t('process_create.voter_layout.title', { defaultValue: 'How voters see the questions' })}
      />
      <Dialog.Body p='0'>
        <Grid
          minH='full'
          templateRows={{ base: 'auto 1fr', md: 'auto' }}
          templateColumns={{ base: '1fr', md: 'minmax(0, 1fr) 20rem', lg: 'minmax(0, 1fr) 22rem' }}
        >
          <Stack px='6' py='5' gap='6'>
            <ChoiceGroup
              label={t('process_create.voter_layout.opening.label', { defaultValue: 'Who opens the questions?' })}
              value={choices.startPaused ? 'paused' : 'start'}
              onChange={(value) => set({ startPaused: value === 'paused' })}
              options={[
                {
                  value: 'start',
                  label: t('process_create.voter_layout.opening.start', { defaultValue: 'Automatically' }),
                  help: t('process_create.voter_layout.opening.start_help', {
                    defaultValue:
                      'Every question opens at the start and closes when the vote ends. Best for votes that run over several days.',
                  }),
                },
                {
                  value: 'paused',
                  label: t('process_create.voter_layout.opening.paused', { defaultValue: 'I open them' }),
                  help: t('process_create.voter_layout.opening.paused_help', {
                    defaultValue:
                      "Questions start paused. You open and close them from the vote's page, one by one or in groups. Best for a live meeting.",
                  }),
                },
              ]}
            />
            <ChoiceGroup
              label={t('process_create.voter_layout.layout.label', { defaultValue: 'How are the questions shown?' })}
              value={choices.oneByOne ? 'oneByOne' : 'together'}
              onChange={(value) => set({ oneByOne: value === 'oneByOne' })}
              options={[
                {
                  value: 'together',
                  label: t('process_create.voter_layout.layout.together', { defaultValue: 'All on one screen' }),
                  help: t('process_create.voter_layout.layout.together_help', {
                    defaultValue:
                      'Voters see every question together and vote on all of them at once. Best for a few short questions.',
                  }),
                },
                {
                  value: 'oneByOne',
                  label: t('process_create.voter_layout.layout.one_by_one', { defaultValue: 'One per screen' }),
                  help: t('process_create.voter_layout.layout.one_by_one_help', {
                    defaultValue:
                      'Voters answer one question at a time and review their answers before voting. Best for many or long questions.',
                  }),
                },
              ]}
            />
            <VisibilityGroup choices={choices} onChange={(showAllQuestions) => set({ showAllQuestions })} />
          </Stack>
          {/* The voter's side on its own surface, as in the sign-in dialog. */}
          <Box
            px='6'
            pt={{ base: '3', md: '5' }}
            pb={{ base: '4', md: '6' }}
            bg='surface.inset'
            borderColor='border'
            borderStartWidth={{ md: 'hairline' }}
            borderTopWidth={{ base: 'hairline', md: '[0]' }}
          >
            {/* On phones the preview would sit a screen below the choices, so it folds away behind a toggle there. */}
            <Button
              variant='disclosure'
              size='sm'
              w='full'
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
            <Box
              display={{ base: previewOpen ? 'block' : 'none', md: 'block' }}
              pt={{ base: '3', md: '0' }}
              position={{ md: 'sticky' }}
              top='5'
            >
              <VoterLayoutPreview choices={choices} />
            </Box>
          </Box>
        </Grid>
      </Dialog.Body>
      <Dialog.Footer px='6' py='3' borderTopWidth='hairline'>
        <Button variant='ghost' onClick={onClose}>
          {t('actions.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button onClick={save}>{t('process_create.voter_layout.save', { defaultValue: 'Save' })}</Button>
      </Dialog.Footer>
    </>
  )
}

/** The current choices as label and value rows. A question the dialog does not ask has no row. */
const summaryFacts = (t: TFunction, { oneByOne, startPaused, showAllQuestions }: VoterLayoutChoices): Fact[] => {
  const facts: Fact[] = [
    {
      id: 'opening',
      label: t('process_create.voter_layout.summary.opening.label', { defaultValue: 'Questions open' }),
      value: startPaused
        ? t('process_create.voter_layout.summary.opening.paused', { defaultValue: 'When I open them' })
        : t('process_create.voter_layout.summary.opening.start', { defaultValue: 'When the vote starts' }),
    },
    {
      id: 'layout',
      label: t('process_create.voter_layout.summary.layout.label', { defaultValue: 'Questions shown' }),
      value: oneByOne
        ? t('process_create.voter_layout.layout.one_by_one', { defaultValue: 'One per screen' })
        : t('process_create.voter_layout.layout.together', { defaultValue: 'All on one screen' }),
    },
  ]
  if (startPaused || !oneByOne) {
    facts.push({
      id: 'visibility',
      label: startPaused
        ? t('process_create.voter_layout.summary.not_open', { defaultValue: "A question that isn't open" })
        : t('process_create.voter_layout.summary.closed_early', { defaultValue: 'A question closed early' }),
      value: showAllQuestions
        ? t('process_create.voter_layout.summary.visible', { defaultValue: 'Visible to voters' })
        : t('process_create.voter_layout.preview.hidden', { defaultValue: 'Hidden from voters' }),
    })
  }
  return facts
}

/**
 * How voters see the questions, in one card above them: the current choices in rows and a Change button that opens the
 * dialog. With the flag off only a draft that already made a choice shows it, read-only, so the save keeps what it
 * holds.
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

  const title = t('process_create.voter_layout.title', { defaultValue: 'How voters see the questions' })
  const usual = !oneByOne && !startPaused && !showAllQuestions
  const card = (
    <Card.Root variant='frame' as='section' aria-label={title}>
      {/* The usual setup needs no reading, so the choices wait folded; any other setup opens unfolded. The arrow is the
          fold's trigger, at the left of the title and its description. */}
      <AccordionRoot collapsible defaultValue={usual ? [] : ['choices']}>
        <AccordionItem value='choices' border='[none]'>
          <Card.Header>
            <SectionHeader
              title={
                <AccordionItemTrigger px='0' py='0' justifyContent='flex-start' alignItems='center' gap='4'>
                  <AccordionItemIndicator />
                  <Stack gap='1.5' textAlign='start'>
                    <Text as='span'>{title}</Text>
                    <Text as='span' textStyle='body-sm' color='fg.muted'>
                      {t('process_create.voter_layout.description', {
                        defaultValue: 'Choose when each question opens and how voters go through them.',
                      })}
                    </Text>
                  </Stack>
                </AccordionItemTrigger>
              }
              actions={
                enabled && (
                  <Dialog.Trigger asChild>
                    {/* data-testid: the e2e create helper opens the dialog here; the card's only other handle is its copy. */}
                    <Button variant='outline' size='sm' alignSelf='start' data-testid='voter-layout-edit'>
                      {t('process_create.voter_layout.edit', { defaultValue: 'Change' })}
                    </Button>
                  </Dialog.Trigger>
                )
              }
            />
          </Card.Header>
          <AccordionItemContent>
            <FactList facts={summaryFacts(t, { oneByOne, startPaused, showAllQuestions })} />
            {(usual || !enabled) && (
              <Card.Footer pt='3'>
                <Text textStyle='caption' color='fg.muted'>
                  {enabled
                    ? t('process_create.voter_layout.usual', {
                        defaultValue: 'This is the usual setup. You can change it until you publish.',
                      })
                    : t('process_create.voter_layout.locked', {
                        defaultValue: "This draft already has these settings. You can't change them here.",
                      })}
                </Text>
              </Card.Footer>
            )}
          </AccordionItemContent>
        </AccordionItem>
      </AccordionRoot>
    </Card.Root>
  )

  if (!enabled) return card
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => setOpen(details.open)}
      size={{ base: 'full', md: 'xl' }}
      scrollBehavior='inside'
      // Mounted only while open: closing it discards the choices it holds, the next opening reads the form again.
      lazyMount
      unmountOnExit
    >
      {card}
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            maxW={{ md: '3xl' }}
            minH={{ md: 'auto' }}
            borderRadius={{ md: 'l3' }}
            mx={{ md: '4' }}
            overflow='hidden'
          >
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
  )
}
