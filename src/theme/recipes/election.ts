import { defineRecipe, defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import {
  questionChoiceAnatomy,
  questionsAnatomy,
  questionsConfirmationAnatomy,
  questionsEmptyAnatomy,
  questionTipAnatomy,
  questionTypeBadgeAnatomy,
  resultsAnatomy,
  votedAnatomy,
  voteWeightAnatomy,
} from '~theme/react-components/anatomy/election'
import { chosenEdge, solidEdge } from './solidEdge'
import { touchTarget } from './touchTarget'
import { link } from './typography'

export const ElectionDescription = defineRecipe({
  base: {
    color: 'fg.muted',
  },
})

export const ElectionVideo = defineRecipe({
  base: {
    w: 'full',
  },
})

// The organiser's header image on the voter page: the card's 12px corners, cut the picture.
export const ElectionHeader = defineRecipe({
  base: {
    w: 'full',
    borderRadius: 'xl',
    overflow: 'hidden',
  },
})

export const ElectionTitle = defineRecipe({
  // Typography lives in the variants: a variant with a `textStyle` must not also get these from the base.
  base: {
    textAlign: 'center',
    mb: '3',
  },
  variants: {
    size: {
      md: { fontSize: 'xl', fontWeight: 'bold', lineHeight: 'short' },
      // Public process page header.
      hero: {
        textStyle: 'display',
        textAlign: 'left',
        mb: '5',
      },
      // Process page of the organization dashboard: the page title.
      page: {
        textStyle: 'page-title',
        textAlign: 'start',
      },
      // Shared-census process cards.
      card: {
        fontSize: 'lg',
        fontWeight: 'bold',
        lineHeight: 'short',
        mb: '0',
      },
      // One-line process rows of the organization dashboard.
      row: {
        fontSize: 'md',
        fontWeight: 'bold',
        lineHeight: 'short',
        textAlign: 'left',
        mb: '0',
        truncate: true,
      },
    },
  },
  defaultVariants: {
    size: 'md',
  },
})

export const ElectionQuestions = defineSlotRecipe({
  slots: questionsAnatomy,
  base: {
    title: {
      display: 'block',
      textAlign: 'start',
      lineHeight: 'question',
      fontSize: 'ballot.question',
      fontWeight: 'semibold',
      letterSpacing: 'heading.question',
      mb: '6',
    },
    description: {
      fontSize: 'lg',
      letterSpacing: 'voter',
      color: 'fg.muted',
      mb: '4',
    },
    body: {
      width: 'full',
    },

    error: {
      display: 'flex',
      justifyContent: 'center',
    },
  },
  variants: {
    layout: {
      list: {
        container: {
          '& + &': {
            mt: '10',
          },
        },
        title: {
          mb: '0',
        },
        stack: {
          display: 'flex',
          flexDirection: 'column',
          gap: '3',
        },
      },
      grid: {
        container: {
          '& + &': {
            mt: '10',
          },
        },
        title: {
          mb: '0',
        },
        stack: {
          display: 'grid',
          gridTemplateColumns: {
            base: '1fr',
            md: 'repeat(2, minmax(0, 1fr))',
            lg: 'repeat(3, minmax(0, 1fr))',
          },
          gap: '4',
        },
      },
      // The voter page: one question per screen. Its help 10px under the title in the muted ink, and its options a
      // column 10px apart, 22px under the help (28px from `lg`).
      voter: {
        title: { mb: '0' },
        description: { textStyle: 'ballot-body', color: 'fg.muted', mt: '2.5', mb: '0' },
        stack: {
          display: 'flex',
          flexDirection: 'column',
          gap: '2.5',
          mt: { base: 'ballot.options', lg: '7' },
        },
      },
      // The voter page when the options carry images: small cards side by side, so several fit in a row and the
      // voter compares them without scrolling. Two on a phone, three from `md`.
      voterGrid: {
        title: { mb: '0' },
        description: { textStyle: 'ballot-body', color: 'fg.muted', mt: '2.5', mb: '0' },
        // No row gap: it would also open inside each card's subgrid and push the text down in a row with no image. The
        // cards carry the 10px as their top margin, so `mt` is the `voter` stack's (`ballot.options`, `7`) minus 10px.
        stack: {
          display: 'grid',
          gridTemplateColumns: { base: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' },
          columnGap: '2.5',
          rowGap: '0',
          mt: { base: '3', lg: '4.5' },
        },
      },
    },
  },
  defaultVariants: {
    layout: 'list',
  },
})

export const ElectionResults = defineSlotRecipe({
  slots: resultsAnatomy,
  base: {
    wrapper: {
      display: 'grid',
      gridTemplateColumns: '1fr',
      alignItems: 'start',
      gap: '6',
    },
    body: {
      display: 'flex',
      flexDirection: 'column',
      gap: '3',
    },
    header: {
      mb: '4',
    },
    // The choice's title and tally, on one line above its `results` bar.
    choiceHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: '4',
      mb: '1',
    },
    choiceTitle: {
      color: 'fg',
      fontSize: 'sm',
      fontWeight: 'medium',
      minW: '0',
      overflowWrap: 'break-word',
    },
    // The tally string carries the percentage, so the whole line takes the figure face.
    choiceVotes: {
      textStyle: 'figure',
      color: 'fg.muted',
      fontSize: 'sm',
      whiteSpace: 'nowrap',
    },
    question: {
      width: 'full',
      minW: '0',
    },
    // One choice of a result. In a final result with a clear leader that row carries `data-leading` (a medium
    // figure) and the others `data-dimmed` (their bar at 0.4). It is highlighted, never called the winner: the
    // organisation decides how many options win. Live, provisional or tied results set neither.
    choice: {
      '&[data-dimmed] [data-scope="progress"][data-part="root"]': {
        opacity: '[0.4]',
      },
      '&[data-leading] [data-result-figure]': {
        fontWeight: 'medium',
      },
    },
  },
})

export const ElectionSchedule = defineRecipe({
  base: {
    fontWeight: 'normal',
    fontSize: 'sm',
    textAlign: 'center',
    color: 'ballot.schedule',
  },
})

// The public ballot's option: a card with the field ring, the chosen one in the accent (context `card`, and the
// voter page's `voter` below).
const cardWrapper = {
  // The minimum height keeps a one-line option as tall as before; the padding gives a wrapped one room.
  minH: '16',
  py: '3',
  px: '4.5',
  borderRadius: 'xl',
  borderWidth: 'hairline',
  borderColor: 'ballot.choice.border',
  transition:
    '[border-color {durations.moderate} ease, box-shadow {durations.moderate} ease, background-color {durations.moderate} ease]',
  bg: 'bg.panel',
  // A second 1px ring of the border's colour: the choice reads 2px without moving the layout. Outside it, the
  // hairline a colour too pale for the page draws (`solidEdge`, transparent otherwise).
  '&[data-state="checked"]': {
    borderColor: 'colorPalette.solid',
    boxShadow: chosenEdge(['0 0 0 {borderWidths.hairline} {colors.colorPalette.solid}'], '{borderWidths.thick}'),
    bg: 'accent.subtle',
    // A line, so in dark the text blue, as the guide draws the chosen option.
    _dark: { borderColor: 'colorPalette.fg', boxShadow: '[0 0 0 1px {colors.colorPalette.fg}]' },
    '& [data-choice-label]': { fontWeight: 'semibold' },
  },
  '& [data-choice-control][data-control-type="checkbox"]': {
    boxSize: 'icon.lg',
    borderRadius: 'xs',
    borderWidth: 'mark',
    borderColor: 'ballot.choice.ring',
    bg: 'transparent',
    // The fill replaces the outline, so the edge is drawn on the box's outer boundary and the size holds.
    '&[data-state="checked"]': {
      borderWidth: '[0]',
      bg: 'colorPalette.solid',
      color: 'accent.contrast',
      boxShadow: solidEdge,
    },
  },
  '&:has(input:focus-visible)': {
    outlineWidth: '{borderWidths.focusRing}',
    outlineStyle: 'solid',
    outlineColor: 'colorPalette.focusRing',
    outlineOffset: '{spacing.0.5}',
  },
  '&[data-disabled="true"]': {
    opacity: 'inactive',
    cursor: 'disabled',
  },
} satisfies SystemStyleObject

// The voter page's option (its own slot, mounted by the voter page): the card above at the board's measures, 8px and
// 16px inside (18px from `md`), a 22px radio or checkbox (4px corners) and the label on the running line height. The
// radio mark is drawn here, so the voter's slot gives it no look props of its own. A blank vote (`data-quiet`) and an
// option that cannot be chosen now (`data-disabled`, a paused vote) keep their box and turn the text quiet unless
// chosen.
const voterWrapper = {
  ...cardWrapper,
  py: '2',
  px: { base: '4', md: '4.5' },
  '& [data-choice-control][data-control-type="checkbox"]': {
    ...cardWrapper['& [data-choice-control][data-control-type="checkbox"]'],
    boxSize: 'mark.ballot',
    borderRadius: 'sm',
    // The ring is an inset shadow of the mark width, not a border: a 1.5px border paints 1px at DPR 1. A chosen
    // box keeps the brand edge it already draws.
    borderWidth: '[0]',
    boxShadow: 'mark.field',
    // Forced colours drop box shadows, so the ring falls back to its border width there.
    _highContrast: { borderWidth: 'mark' },
    '& svg': { boxSize: '3.5' },
  },
  '& [data-choice-mark]': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSize: 'mark.ballot',
    borderRadius: 'full',
    borderWidth: '[0]',
    boxShadow: 'mark.field',
    _highContrast: { borderWidth: 'mark' },
    color: 'accent.contrast',
    '& svg': { boxSize: '3.5' },
  },
  '&[data-state="checked"] [data-choice-mark]': { bg: 'colorPalette.solid', boxShadow: solidEdge },
  '&[data-disabled="true"]': { opacity: 'opaque', cursor: 'unavailable' },
  // A paused vote keeps every option readable: the SDK's own half opacity on the control and label is undone.
  '&[data-disabled="true"] :is([data-part="control"], [data-part="label"], [data-choice-mark])': { opacity: 'opaque' },
  '&[data-disabled="true"]:not([data-state="checked"])': { color: 'fg.subtle' },
  '&[data-quiet]:not([data-state="checked"])': { color: 'fg.subtle' },
} satisfies SystemStyleObject

// The button sizes grow to a touch target under `lg`, step by step, so a fixed size has to be said at each step.
const openerSize = { base: '7', md: '7', lg: '7' } as const

// A button that is only its icon. It keeps its text as its name.
const iconOnly = { px: '0', '& > span': { display: 'none' } } satisfies SystemStyleObject

export const QuestionChoice = defineSlotRecipe({
  slots: questionChoiceAnatomy,
  base: {
    wrapper: {
      '& [data-choice-control]': {
        flexShrink: 0,
      },
      // The chosen radio's disc (react-components/election.tsx), edged when the colour is too pale for the page.
      '&[data-state="checked"] [data-choice-mark]': { boxShadow: solidEdge },
    },

    skeleton: {
      w: 'full',
      aspectRatio: 'landscape',
    },

    image: {
      w: 'full',
      h: 'full',
      borderTopRadius: 'xl',
      objectFit: 'cover',
      objectPosition: 'center',
      '&[data-failed]': { opacity: 'failed' },
    },

    // Over the whole image while another one is on its way or about to be dropped (the organiser's card). It needs a
    // positioned parent of the image's size.
    imageScrim: {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: '4',
      textAlign: 'center',
      borderTopRadius: 'xl',
      bg: 'scrim',
      color: 'scrim.fg',
    },

    // The option label is larger than body text and medium; the chosen one turns semibold (see `context`).
    // Set on both controls: the checkbox label would otherwise pass on its smaller one.
    label: {
      fontSize: 'ballot.option',
      lineHeight: 'short',
      fontWeight: 'medium',
      wordBreak: 'break-word',
    },

    description: {
      textStyle: 'body',
      wordBreak: 'break-word',
    },
  },
  variants: {
    context: {
      content: {
        wrapper: {
          gap: '2',
          height: 'full',
        },
      },
      card: {
        wrapper: cardWrapper,
      },
      voter: {
        wrapper: voterWrapper,
        label: { lineHeight: 'moderate' },
      },
      // The organiser's card of an option with an image. With `grid` it is the voter's card, typed in place.
      editor: {
        wrapper: cardWrapper,
      },
      plain: {
        wrapper: {
          border: '[none]',
          p: '0',
          bg: 'transparent',
        },
      },
    },
    layout: {
      list: {
        wrapper: {
          display: 'flex',
          alignItems: 'center',
          gap: '3.5',
          '& [data-choice-body]': {
            display: 'flex',
            flexDirection: 'column',
            gap: '1',
            flex: 1,
            minW: '0',
          },
        },
      },
      grid: {
        wrapper: {
          display: 'flex',
          flexDirection: 'column',
          height: 'full',
          position: 'relative',
          alignItems: 'start',
          w: 'full',
          p: '0',
          '& [data-choice-control]': {
            position: 'absolute',
            top: '2',
            right: '2',
            zIndex: 'docked',
          },
          '& [data-choice-control][data-control-type="checkbox"]': {
            borderWidth: 'hairline',
            borderColor: 'border',
            bg: 'bg.panel',
          },
          '& [data-choice-control][data-control-type="radio"]': {
            bg: 'transparent',
            border: '[none]',
            boxShadow: '[none]',
            p: '0',
            borderRadius: 'full',
          },
          '& [data-choice-media]': {
            width: 'full',
            display: 'block',
            overflow: 'hidden',
          },
          '& [data-choice-body]': {
            p: '4',
            display: 'flex',
            flexDirection: 'column',
            gap: '1',
            flex: 1,
            minW: '0',
          },
          '& [data-choice-body][data-compact]': {
            p: '0',
          },
        },
      },
    },
  },
  compoundVariants: [
    // An image option, for the voter and in the organiser's editor, which has to show what the voter gets: a small card
    // with the image inside its padding, never against the border. The text is set smaller, as the card is a third of
    // the column.
    {
      layout: 'grid',
      context: ['voter', 'editor'],
      css: {
        wrapper: {
          p: '2',
          px: '2',
          py: '2',
          '& [data-choice-media]': { mb: '2', borderRadius: 'md' },
          '& [data-choice-body]': { p: '0', gap: '0.5' },
        },
        image: { borderTopRadius: 'md' },
        imageScrim: { borderTopRadius: 'md' },
        label: { fontSize: 'sm', lineHeight: 'short' },
        description: { textStyle: 'caption', fontWeight: 'medium', color: 'fg.muted' },
      },
    },
    // On the voter page the radio or checkbox goes beside the label under the image, never over it. Each card spans two
    // rows of the question's grid (image, text), so text lines up across a row; its top margin is the row spacing, and
    // as a subgrid it ignores `minH`, so a card with no image is as tall as its text.
    {
      layout: 'grid',
      context: 'voter',
      css: {
        wrapper: {
          display: 'grid',
          gridRow: 'span 2',
          gridTemplateRows: 'subgrid',
          // Without subgrid support the grid layout's full height plus the top margin would overflow the card's area.
          height: 'auto',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          alignItems: 'start',
          rowGap: '0',
          columnGap: '2',
          mt: '2.5',
          cursor: 'button',
          '& [data-choice-media]': { gridRow: '1', gridColumn: '1 / -1' },
          '& [data-choice-control]': { gridRow: '2', gridColumn: '1', position: 'static', mt: '0.5' },
          '& > :is([data-choice-body], [data-part="label"])': { gridRow: '2', gridColumn: '2', minW: '0' },
        },
        // An option and the button beside it, in the option's place in the question's grid: it takes over the card's
        // rows and top margin, and the card fills it.
        cell: {
          position: 'relative',
          display: 'grid',
          gridRow: 'span 2',
          gridTemplateRows: 'subgrid',
          rowGap: '0',
          minW: '0',
          mt: '2.5',
          '& > [data-layout]': { gridRow: '1 / -1', mt: '0' },
        },
        // As large as the picture and over it: inside the card's border and padding. The grid cannot place it, as the
        // picture has no row of its own without subgrid support.
        opener: {
          position: 'absolute',
          top: '[calc({borderWidths.hairline} + {spacing.2})]',
          insetX: '[calc({borderWidths.hairline} + {spacing.2})]',
          aspectRatio: 'landscape',
          pointerEvents: 'none',
        },
        openerButton: {
          position: 'absolute',
          bottom: '1.5',
          right: '1.5',
          pointerEvents: 'auto',
          h: openerSize,
          minW: openerSize,
          // Not the whole `touchTarget`, whose `position` would take the button out of its corner.
          _before: touchTarget._before,
        },
      },
    },
    // In the editor the texts are fields (`size='text'`): the card's padding above and below them is theirs to press,
    // and under `lg` they take the text of a field, so iOS does not zoom. The description has room for two lines from
    // the start, so it reads as a place for a longer text than the label.
    {
      layout: 'grid',
      context: 'editor',
      css: {
        wrapper: {
          '& [data-choice-body] input': { pt: '2', mt: '-2' },
          '& [data-choice-body] [role="textbox"]': { minH: '[calc(2lh + {spacing.2})]', pb: '2', mb: '-2' },
        },
        label: { fontSize: { base: 'lg', md: 'md', lg: 'sm' } },
        description: { fontSize: { base: 'lg', md: 'md', lg: 'xs' } },
        // The buttons over the picture stay on one line: on one too narrow for them they give up their texts, the one of
        // "Change" first. The widths are what the longest language needs, with the larger buttons there are under `lg`
        // and with the ones from it. In `rem`, as larger texts need more.
        skeleton: { containerType: 'inline-size' },
        adjustButton: {
          lgDown: { '@container (max-width: 16.5rem)': iconOnly },
          lg: { '@container (max-width: 13.25rem)': iconOnly },
        },
        changeButton: {
          lgDown: { '@container (max-width: 20.5rem)': iconOnly },
          lg: { '@container (max-width: 17.5rem)': iconOnly },
        },
      },
    },
  ],
  defaultVariants: {
    context: 'content',
  },
})

export const QuestionsConfirmation = defineSlotRecipe({
  slots: questionsConfirmationAnatomy,
  base: {
    question: {
      '& + &': {
        mt: '4',
      },
    },
    description: {
      color: 'fg.muted',
      fontSize: 'sm',
      whiteSpace: 'pre-line',
      mb: '4',
    },
    title: {
      fontWeight: 'semibold',
    },
    // The same success disc as `Voted`, at the size of a card's title line.
    check: {
      boxSize: '5',
      mt: '0.5',
      flexShrink: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 'full',
      bg: 'status.success.mark',
      color: 'status.success.contrast',
    },
  },
})

export const QuestionsEmpty = defineSlotRecipe({
  slots: questionsEmptyAnatomy,
  base: {
    container: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '3',
      py: '6',
    },
    icon: {
      boxSize: 6,
    },
    description: {
      fontSize: 'sm',
      color: 'fg.subtle',
      textAlign: 'center',
    },
  },
})

export const QuestionsTip = defineSlotRecipe({
  slots: questionTipAnatomy,
  base: {
    wrapper: {
      mt: '4',
      w: 'full',
      display: 'flex',
      justifyContent: 'end',
      alignItems: 'end',
    },
    text: {
      fontSize: 'lg',
      letterSpacing: 'voter',
      color: 'fg.subtle',
    },
  },
  variants: {
    // The voter page's hint under the options: 15px in the muted ink, 14px under them, at the start.
    layout: {
      voter: {
        wrapper: { mt: '3.5', justifyContent: 'flex-start', alignItems: 'flex-start' },
        text: { fontSize: 'item', lineHeight: 'moderate', color: 'fg.muted' },
      },
    },
  },
})

export const QuestionsTypeBadge = defineSlotRecipe({
  slots: questionTypeBadgeAnatomy,
  base: {
    // A ringed tag, never a filled pill.
    box: {
      display: 'inline-flex',
      alignItems: 'center',
      w: '[fit-content]',
      px: '1.5',
      borderWidth: 'hairline',
      borderColor: 'border.emphasized',
      borderRadius: 'xs',
    },
    title: {
      fontSize: 'xs',
      fontWeight: 'medium',
      lineHeight: 'moderate',
      color: 'fg.subtle',
    },
    tooltip: {},
  },
})

export const Voted = defineSlotRecipe({
  slots: votedAnatomy,
  base: {
    // No coloured panel: the green is the disc alone.
    container: {
      bg: 'transparent',
      borderColor: 'border',
      color: 'fg',
      gap: '3',
    },
    // Fil's done disc: a filled disc in the success ink with a white tick.
    icon: {
      boxSize: 'control.floating',
      borderRadius: 'full',
      bg: 'status.success.mark',
      color: 'status.success.contrast',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      '& svg': { boxSize: '6' },
    },
    title: {
      fontSize: 'xl',
      fontWeight: 'semibold',
      color: 'fg',
    },
    description: {
      color: 'fg',
      // Without an explorer the vote id is plain text, so the line has to wrap it on a phone.
      overflowWrap: 'anywhere',
      // The vote id is a bare <a> inside each line's <p>, so it takes the `link` recipe's base.
      '& a': {
        ...link.base,
        wordBreak: 'break-all',
      },
    },
  },
})

export const VoteWeight = defineSlotRecipe({
  slots: voteWeightAnatomy,
  base: {
    wrapper: {
      display: 'flex',
      gap: '2',
    },
    weight: {
      fontWeight: 'semibold',
    },
  },
})
