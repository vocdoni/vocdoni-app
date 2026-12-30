import { defineSlotRecipe } from '@chakra-ui/react'
import { quiet } from './ballotPaper'

// One line of a field, so its undo lines up with its first line.
const line = { base: 'control.touch', md: 'control.tablet', lg: 'control.md' } as const
// The link grows to a touch target step by step, so a smaller one has to be said at each step.
const undoSmall = {
  minH: { base: '0', md: '0' },
  fontSize: { base: 'md', lg: 'sm' },
  fontWeight: 'medium-plus',
} as const

// The organiser's ballot while its texts are edited (Papereta, boards V4VoteEdit and M4VoteEdit): the
// fields and their undo, the list of changes beside them, the page's bottom bar and the rows of the review dialog. The
// questions are `questionSheet`'s.
export const BallotEdit = defineSlotRecipe({
  slots: [
    'band',
    'page',
    'texts',
    'field',
    'headingField',
    'boxedField',
    'inlineField',
    'undo',
    'undoText',
    'undoFlow',
    'label',
    'thumb',
    'aside',
    'rows',
    'row',
    'empty',
    'bar',
    'barRow',
    'count',
    'actions',
    'diffs',
    'diff',
    'where',
    'pair',
    'when',
  ],
  base: {
    // How a save went, over the ballot, in ink with a ring at every width: under way on the card fill (nothing is
    // wrong), landed on a green tint, or failed.
    band: {
      flexWrap: { base: 'wrap', md: 'nowrap' },
      bg: 'surface.card',
      color: 'fg',
      borderWidth: '[0]',
      boxShadow: 'shadow.ring',
      '&[data-tone=success]': {
        bg: 'status.success.bg',
        boxShadow: '[inset 0 0 0 {borderWidths.hairline} {colors.status.success.ring}]',
      },
      '&[data-tone=error]': {
        bg: 'status.error.bg',
        boxShadow: '[inset 0 0 0 {borderWidths.hairline} {colors.status.error.ring}]',
      },
    },
    // Keeps the end of the form clear of the bar fixed under it.
    page: { pb: { base: 'dock', md: '16' } },
    texts: {
      display: 'flex',
      flexDirection: 'column',
      gap: '3.5',
      pt: { base: '3.5', md: '4' },
      pb: { base: '4', md: '4.5' },
    },
    label: { fontSize: { base: 'md', lg: 'sm' }, lineHeight: 'moderate', fontWeight: 'medium', color: 'fg.muted' },
    // A field and its undo, which sits inside it at the end of the first line. The room fits the longest "Undo".
    field: {
      position: 'relative',
      w: 'full',
      minW: '0',
      // Inline, a textarea leaves room for a descender under it.
      '& textarea': { display: 'block' },
      // A text that differs from the saved one.
      '&[data-changed] :is(input, textarea)': {
        pe: '24',
        boxShadow: 'shadow.changed',
        _invalid: { boxShadow: 'shadow.changed.invalid' },
        _highContrast: { borderInlineStartWidth: 'thick' },
      },
    },
    headingField: { fontSize: 'lg', fontWeight: 'semibold', letterSpacing: 'heading.item' },
    boxedField: { fontSize: { base: 'lg', md: 'md' } },
    // A text typed in its place, with no box: only its undo tells that it changed (its option carries the stripe).
    inlineField: {
      position: 'relative',
      w: 'full',
      minW: '0',
      '& textarea': { display: 'block' },
      '&[data-changed]:not([data-stacked]) textarea': { pe: '20' },
    },
    undo: {
      position: 'absolute',
      top: '0',
      insetEnd: '3',
      h: line,
      fontSize: { base: 'md', lg: 'sm' },
    },
    // The same on a text with no box, and in the flow of a narrow card, both as tall as their line.
    undoText: { ...undoSmall, position: 'absolute', top: '0', insetEnd: '0', h: '[1lh]' },
    undoFlow: undoSmall,
    // An option's image in the review: whole, as either version may be a logo or a poster.
    thumb: {
      boxSize: '9',
      objectFit: 'contain',
      borderRadius: 'md',
      bg: 'bg.muted',
      boxShadow: 'shadow.ring',
    },
    // The changes stay in sight beside a long ballot. Below `xl` there is no side column: the bar's count says it.
    aside: { position: 'sticky', top: '4', hideBelow: 'xl' },
    // Its own scroll, clear of the bar, on a vote with more changes than the screen holds.
    rows: { maxH: '[calc(100dvh - {sizes.40})]', overflowY: 'auto' },
    row: {
      px: { base: '4', md: 'card' },
      py: { base: '3', lg: '2.5' },
      borderTopWidth: 'hairline',
      borderColor: 'border.muted',
      textStyle: 'control-touch',
    },
    empty: {
      ...quiet,
      px: { base: '4', md: 'card' },
      pt: 'row',
      pb: 'row.head',
      borderTopWidth: 'hairline',
      borderColor: 'border.muted',
    },
    // Fixed to the foot of the content area, from where the sidebar ends.
    bar: {
      position: 'fixed',
      bottom: '0',
      insetEnd: '0',
      insetStart: { base: '0', lg: '[{sizes.dashboard.menu.expanded}]' },
      '&[data-reduced]': { insetStart: { base: '0', lg: '[{sizes.dashboard.menu.collapsed}]' } },
      zIndex: 'docked',
      px: { base: '4', md: '6', lg: '7' },
      pt: { base: '3', md: '0' },
      pb: { base: '[calc({spacing.4} + env(safe-area-inset-bottom))]', md: '0' },
      bg: 'surface.card',
      borderTopWidth: 'hairline',
      borderColor: { base: 'border.emphasized', md: 'border' },
    },
    // The page's own column, so the buttons end where the cards do on a very wide screen.
    barRow: {
      display: 'flex',
      flexDirection: { base: 'column', md: 'row' },
      alignItems: { base: 'stretch', md: 'center' },
      justifyContent: 'space-between',
      columnGap: '4',
      w: 'full',
      maxW: 'content.medium',
      mx: { '2xl': 'auto' },
      minH: { md: '16' },
    },
    count: {
      fontSize: { base: 'md', lg: 'control' },
      lineHeight: 'moderate',
      fontWeight: 'medium-plus',
      '&:not(:empty)': { mb: { base: '2.5', md: '0' } },
    },
    actions: { display: 'flex', gap: '2', ms: { md: 'auto' }, '& > *': { flex: { base: '1 1 0', md: 'none' } } },
    diffs: { borderTopWidth: 'hairline', borderColor: 'border' },
    diff: {
      px: { base: '4', md: 'card', lg: '7' },
      pt: 'row',
      pb: '3',
      _notFirst: { borderTopWidth: 'hairline', borderColor: 'border.muted' },
    },
    where: { fontSize: { base: 'md', lg: 'control' }, lineHeight: 'moderate', fontWeight: 'semibold' },
    // Before and now, their two words in one column.
    pair: {
      display: 'grid',
      gridTemplateColumns: '[minmax({sizes.11}, auto) minmax(0, 1fr)]',
      columnGap: '2',
      rowGap: '1',
      mt: '1',
      fontSize: { base: 'item', lg: 'md' },
      lineHeight: 'moderate',
    },
    when: { fontSize: 'xs', lineHeight: '[1.65]', fontWeight: 'medium', color: 'fg.subtle' },
  },
})
