import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'

// Where the shell keeps clear of the phone's action bar (ui/ActionBar, recipe `questionDock` variant `ballot`) and
// hands it the credit.
const WITH_BAR = '&:has([data-scope="action-bar"][data-part="root"])'
// The bar of three buttons is taller: its own clearance, which wins over the one above by its extra attribute.
const WITH_STACKED_BAR = '&:has([data-scope="action-bar"][data-part="root"][data-layout="stacked"])'

// The vote's status line in the strip, the rail head and the column: a long date wraps instead of running past the
// column (conformance pass 2, R-2), the dot on the first line. Chakra's Status carries classes, not data-part.
const WRAPPING_STATUS = {
  '& .chakra-status__root': { whiteSpace: 'normal', alignItems: 'flex-start' },
  '& .chakra-status__indicator': { flexShrink: 0, mt: '1.5' },
} satisfies SystemStyleObject

// The voter page's frame (ui/VoterShell), boards V4Voter* and M4Voter*: the top bar, the vote's strip below `lg`, the
// body with the agenda rail from `lg`, and the "made with Vocdoni" credit at the foot. The column is the whole width on
// a phone (20px sides), 560px on a tablet and 600px from `lg`; the `column` variant sets the measure inside it.
export const VoterShell = defineSlotRecipe({
  slots: [
    'root',
    'topbar',
    'brand',
    'symbol',
    'name',
    'actions',
    'strip',
    'head',
    'title',
    'body',
    'rail',
    'railHead',
    'columnHead',
    'main',
    'foot',
    'credit',
    'made',
    'links',
  ],
  base: {
    root: {
      display: 'flex',
      flexDirection: 'column',
      minH: '[100dvh]',
      bg: 'bg.panel',
      color: 'fg',
      textStyle: 'ballot-body',
      fontVariantNumeric: 'tabular-nums',
      // With an action bar: below `md` the column keeps clear of the fixed bar and the credit moves into the bar.
      [`${WITH_BAR} [data-scope="voter-shell"][data-part="main"]`]: {
        pb: { base: '[calc({spacing.ballot.dock} + env(safe-area-inset-bottom))]', md: '10' },
      },
      [`${WITH_STACKED_BAR} [data-scope="voter-shell"][data-part="main"]`]: {
        pb: { base: '[calc({spacing.ballot.dock.stacked} + env(safe-area-inset-bottom))]', md: '10' },
      },
      [`${WITH_BAR} [data-scope="voter-shell"][data-part="foot"]`]: {
        display: { base: 'none', md: 'flex' },
      },
    },
    // 56px tall with 20px sides, 64px with 32px sides from `lg`, over the light rule.
    topbar: {
      display: 'flex',
      alignItems: 'center',
      gap: '3',
      flexShrink: 0,
      h: { base: '14', lg: '16' },
      px: { base: '5', lg: '8' },
      borderBottomWidth: 'hairline',
      borderColor: 'border.muted',
    },
    // An organisation's logo is often dark artwork on a transparent background: in dark mode it gets the light tile of
    // the header logo (Layout/Logo), on the image alone so the Vocdoni symbol stays in ink.
    brand: {
      display: 'flex',
      alignItems: 'center',
      flexShrink: 0,
      h: 'ballot.logo',
      color: 'fg',
      '& img': {
        _dark: {
          bgColor: 'auth.logo.tile.bg',
          border: 'sm',
          borderColor: 'auth.logo.tile.border',
          borderRadius: 'md',
          p: '1',
          boxSizing: 'content-box',
        },
      },
    },
    // The Vocdoni symbol when the vote shows no organisation logo: 22px tall, in ink.
    symbol: { h: 'ballot.symbol', w: 'auto' },
    name: { minW: '0', textStyle: 'topbar-name', truncate: true },
    actions: {
      display: 'flex',
      alignItems: 'center',
      gap: '4',
      ms: 'auto',
      flexShrink: 0,
      textStyle: 'topbar-link',
      color: 'fg.muted',
    },
    // Below `lg`: the vote's title and status over the step progress, ruled off; 560px wide and centred on a tablet.
    // Positioned, so the progress line can sit on its bottom rule.
    strip: {
      display: { base: 'flex', lg: 'none' },
      flexDirection: 'column',
      position: 'relative',
      alignSelf: 'center',
      w: 'full',
      maxW: { base: 'full', md: 'lead' },
      px: { base: '5', md: '0' },
      pt: { base: '3', md: '4.5' },
      pb: { base: '2.5', md: '3.5' },
      borderBottomWidth: 'hairline',
      borderColor: 'border',
    },
    head: { display: 'flex', flexDirection: 'column', gap: '0.5', ...WRAPPING_STATUS },
    title: { textStyle: 'ballot-rail-title' },
    body: {
      display: 'flex',
      flex: '1',
      flexDirection: { base: 'column', lg: 'row' },
      justifyContent: { base: 'flex-start', lg: 'center' },
      alignItems: { base: 'stretch', lg: 'flex-start' },
      gap: { base: '0', lg: 'ballot.gutter' },
      px: { base: '0', lg: '8' },
      pt: { base: '0', lg: '14' },
      // From `xl` the column keeps the centre track and the rail takes the one on its left, so moving between screens,
      // with the rail or without it, never shifts the column. Below `xl` the rail and the column do not fit that way.
      xl: {
        display: 'grid',
        gridTemplateColumns: '[minmax({sizes.ballot.rail}, 1fr) {sizes.ballot.column} minmax(0, 1fr)]',
      },
    },
    // From `lg`: 280px beside the column, the vote's head ruled off over the agenda.
    rail: {
      display: { base: 'none', lg: 'flex' },
      flexDirection: 'column',
      gap: '6',
      w: 'ballot.rail',
      flexShrink: 0,
      xl: { gridColumn: '1', gridRow: '1', justifySelf: 'end' },
    },
    railHead: {
      ...WRAPPING_STATUS,
      display: 'flex',
      flexDirection: 'column',
      gap: '1',
      pb: '5',
      borderBottomWidth: 'hairline',
      borderColor: 'border',
    },
    // From `lg`, a screen with the vote's head and no rail: the head over the column, ruled off as the rail's.
    columnHead: {
      ...WRAPPING_STATUS,
      display: { base: 'none', lg: 'flex' },
      flexDirection: 'column',
      gap: '1',
      pb: '5',
      mb: '8',
      borderBottomWidth: 'hairline',
      borderColor: 'border',
    },
    main: {
      ...WRAPPING_STATUS,
      display: 'flex',
      flexDirection: 'column',
      w: 'full',
      maxW: { base: 'full', md: 'lead', lg: 'ballot.column' },
      minW: '0',
      alignSelf: { base: 'stretch', md: 'center', lg: 'flex-start' },
      px: { base: '5', md: '0' },
      pt: { base: '5', md: '9', lg: '0' },
      pb: { base: '5', md: '10' },
      xl: { gridColumn: '2', gridRow: '1' },
    },
    // The credit's row at the page's foot: 48px, centred, and taller only when the credit wraps.
    foot: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, minH: '12' },
    // "Votació feta amb", the wordmark, then the terms and privacy links, 12px apart in the quiet ink (the wordmark
    // 13px tall). On a narrow phone the links wrap as a unit, each on one line, with no separator: one left dangling
    // at a wrap looked broken.
    credit: {
      display: 'inline-flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      columnGap: '3',
      rowGap: '0',
      textStyle: 'caption',
      color: 'fg.subtle',
      '& svg': { h: 'wordmark.credit', w: 'auto' },
    },
    // The words and the wordmark, kept together, 6px apart.
    made: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '1.5',
    },
    links: { '& a': { whiteSpace: 'nowrap' } },
  },
  variants: {
    // Every screen shares one column from `lg` (600px; 560px on a tablet), so its left edge stays put from screen to
    // screen. `full` fills it (the ballot, the receipt, the room, the results); `lead` keeps the text at the 560px
    // measure, anchored left.
    column: {
      full: {},
      lead: { main: { pe: { lg: 'ballot.lead' } } },
    },
  },
  defaultVariants: { column: 'lead' },
})
