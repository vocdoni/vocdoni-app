import { defineSlotRecipe } from '@chakra-ui/react'
import { quiet } from './ballotPaper'

// One line of a field, so what sits beside a field (its number, its mark, its undo) lines up with its first line.
const line = { base: 'control.touch', md: 'control.tablet', lg: 'control.md' } as const

// The organiser's ballot while its texts are edited (Papereta, boards V4VoteEdit and M4VoteEdit): the same cards as
// `ballotPaper` with a field in place of each text, the list of changes beside them, the page's bottom bar and the rows
// of the review dialog. The number, the marks and the small labels are `ballotPaper`'s.
export const BallotEdit = defineSlotRecipe({
  slots: [
    'band',
    'page',
    'texts',
    'field',
    'titleField',
    'optionField',
    'quietField',
    'undo',
    'head',
    'number',
    'fields',
    'option',
    'lead',
    'picker',
    'pick',
    'thumb',
    'pen',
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
    titleField: { fontSize: 'lg', fontWeight: 'semibold', letterSpacing: 'heading.item' },
    optionField: { fontSize: { base: 'lg', md: 'md' } },
    quietField: { fontSize: { base: 'lg', md: 'md', lg: 'sm' }, color: 'fg.muted' },
    undo: {
      position: 'absolute',
      top: '0',
      insetEnd: '3',
      h: line,
      fontSize: { base: 'md', lg: 'sm' },
    },
    head: {
      display: 'grid',
      gridTemplateColumns: '[{sizes.6} minmax(0, 1fr)]',
      columnGap: '2',
      pt: { base: '3', md: '4' },
      pb: { base: '3.5', md: 'paper' },
      px: { base: '4', md: 'card' },
    },
    number: { display: 'flex', alignItems: 'center', h: line },
    fields: { flex: '1', minW: '0', display: 'flex', flexDirection: 'column', gap: '3' },
    // From `md` the options line up with the title, as on the ballot; on a phone the mark takes the card's edge, so the
    // fields keep their width.
    option: {
      display: 'flex',
      alignItems: 'flex-start',
      gap: '3',
      ps: { base: '4', md: '[calc({spacing.card} + {spacing.6} + {spacing.2})]' },
      pe: { base: '4', md: 'card' },
      py: '2.5',
      borderTopWidth: 'hairline',
      borderColor: 'border.muted',
    },
    lead: {
      flexShrink: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      w: { base: '9', md: 'auto' },
      h: line,
      // An image takes the mark's place on a phone.
      '&[data-with-image]': { display: { base: 'none', md: 'flex' } },
    },
    picker: { flexShrink: '0' },
    // The option's image as a button that replaces it: 36px, in a touch target below `lg`.
    pick: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxSize: { base: 'control.touch', md: 'control.tablet', lg: '9' },
      borderRadius: 'md',
      cursor: 'button',
      focusVisibleRing: 'outside',
      focusRingColor: 'colorPalette.focusRing',
    },
    // Shown whole, never cropped: it may be a logo or a poster.
    thumb: {
      flexShrink: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxSize: '9',
      objectFit: 'contain',
      borderRadius: 'md',
      bg: 'bg.muted',
      boxShadow: 'shadow.ring',
      '&[data-changed]': { boxShadow: '[0 0 0 {borderWidths.thick} {colors.accent.line}]' },
    },
    pen: {
      position: 'absolute',
      insetEnd: { base: '-0.5', lg: '-1' },
      bottom: { base: '-0.5', lg: '-1' },
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxSize: '4.5',
      borderRadius: 'full',
      bg: 'surface.card',
      color: 'fg.muted',
      boxShadow: 'shadow.control',
      _icon: { boxSize: '2.5' },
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
