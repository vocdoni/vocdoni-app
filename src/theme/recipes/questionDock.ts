import { defineSlotRecipe } from '@chakra-ui/react'

// The phone's bottom action bar of a question-by-question vote (board M4VoteOne): fixed to the screen, padded for the
// home indicator, with the active question's name over its buttons (equal parts: the buttons grow). Phone only: from `md` the buttons
// stay in the question's row. `page` goes on the page around it and keeps the content clear of the bar.
// The voter page's action bar (ui/ActionBar) is the `ballot` variant, with the `primary`, `secondary`, `tertiary` and
// `credit` slots; `layout='stacked'` lays out a bar of three buttons.
export const QuestionDock = defineSlotRecipe({
  slots: ['page', 'root', 'line', 'title', 'note', 'actions', 'primary', 'secondary', 'tertiary', 'credit'],
  base: {
    page: {
      '&:has([data-scope="question-dock"][data-part="root"])': {
        pb: { base: '[calc({spacing.dock} + env(safe-area-inset-bottom))]', md: '0' },
      },
    },
    root: {
      display: { base: 'flex', md: 'none' },
      flexDirection: 'column',
      gap: '2.5',
      position: 'fixed',
      insetX: '0',
      bottom: '0',
      zIndex: 'sticky',
      pt: '3',
      px: '4',
      pb: '[calc({spacing.4} + env(safe-area-inset-bottom))]',
      bg: 'surface.card',
      borderTopWidth: 'hairline',
      borderColor: 'border.emphasized',
    },
    line: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: '3',
      textStyle: 'body',
    },
    title: { minW: '0', fontWeight: 'semibold', truncate: true },
    note: { flexShrink: 0, color: 'fg.subtle' },
    actions: { display: 'flex', gap: '2' },
  },
  variants: {
    variant: {
      // The voter's action bar: fixed to the bottom below `md`, the note above the buttons and the credit under them.
      // From `md` a row in the flow, the note after the buttons and no credit (the voter shell prints it at the foot).
      // The shell keeps its column clear of the bar.
      ballot: {
        root: {
          display: 'flex',
          position: { base: 'fixed', md: 'static' },
          flexDirection: { base: 'column', md: 'row' },
          alignItems: { base: 'stretch', md: 'center' },
          gap: { base: '2.5', lg: '3' },
          mt: { base: '0', md: '8' },
          px: { base: '5', md: '0' },
          pt: { base: '3', md: '0' },
          pb: { base: '[env(safe-area-inset-bottom)]', md: '0' },
          zIndex: { base: 'sticky', md: '[auto]' },
          bg: { base: 'surface.card', md: 'transparent' },
          borderTopWidth: { base: 'hairline', md: '[0]' },
          borderColor: 'border',
        },
        note: {
          order: { base: -1, md: 0 },
          flexShrink: 1,
          minW: '0',
          ms: { base: '0', md: '2' },
          textStyle: 'body',
          color: 'fg.subtle',
        },
        actions: { gap: { base: '2.5', lg: '3' }, flexShrink: 0 },
        primary: { display: 'grid', flex: { base: '1 1 0', md: '0 0 auto' }, minW: '0' },
        secondary: { display: 'grid', flex: '0 0 auto' },
        tertiary: { display: 'grid', flex: '0 0 auto' },
        // The credit's row spans the bar's whole width (it sits inside the bar's 20px sides), 12px in from each
        // edge, so the one-line credit of the boards fits a 390px phone (conformance pass 2, R-1).
        credit: {
          display: { base: 'flex', md: 'none' },
          alignItems: 'center',
          justifyContent: 'center',
          minH: 'ballot.credit',
          mt: '-1.5',
          mx: '-5',
          px: '3',
        },
      },
    },
    layout: {
      row: {},
      // Three buttons: below `md` the main action takes the bar's width and the other two share the row under it, their
      // labels wrapping (ActionBar makes them `multiline`). The note takes a row of its own, and a row of buttons too
      // wide for the column wraps.
      stacked: {
        root: { flexDirection: { base: 'column', md: 'column' }, alignItems: { base: 'stretch', md: 'stretch' } },
        note: { ms: { base: '0', md: '0' } },
        actions: { flexWrap: 'wrap' },
        primary: { order: { base: -1, md: 0 }, flex: { base: '1 1 100%', md: '0 0 auto' } },
        secondary: { flex: { base: '1 1 0', md: '0 0 auto' } },
        tertiary: { flex: { base: '1 1 0', md: '0 0 auto' } },
      },
    },
  },
})
