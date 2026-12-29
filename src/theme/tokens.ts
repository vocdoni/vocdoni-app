import { defineTokens } from '@chakra-ui/react'
import { colors } from './colors'
import { FONT_STACKS, FONT_WEIGHTS } from './fonts'

const fonts = defineTokens.fonts({
  body: { value: FONT_STACKS.body },
  heading: { value: FONT_STACKS.heading },
  figure: { value: FONT_STACKS.figure },
  mono: { value: FONT_STACKS.mono },
})

// One token per step of the ladder in fonts.ts, which sits next to the family so the two change together.
const fontWeights = defineTokens.fontWeights(
  Object.fromEntries(Object.entries(FONT_WEIGHTS).map(([name, weight]) => [name, { value: String(weight) }]))
)

// Fil's smaller steps, over Chakra's `xs` to `2xl`; `control` is the size of a control's label and value
// (button, field, menu item). `2xs` and `3xl` upward stay Chakra's.
const fontSizes = defineTokens.fontSizes({
  xs: { value: '0.75rem' },
  // 12.5px: a touch dropdown's captions and second lines.
  'xs-plus': { value: '0.78125rem' },
  sm: { value: '0.8125rem' },
  control: { value: '0.84375rem' },
  md: { value: '0.875rem' },
  lg: { value: '1rem' },
  xl: { value: '1.25rem' },
  '2xl': { value: '1.75rem' },
  // The phone and tablet steps of the type that grows with the screen (see textStyles.ts): `page` the page title
  // on a phone, `item` a row title from `md`, `feature` the larger row title on a phone, `vote` a vote's title on a
  // phone, and the control text of a touch screen (`item` 15px, `lg` 16px for fields so iOS does not zoom).
  page: { value: '1.5rem' },
  item: { value: '0.9375rem' },
  feature: { value: '1.1875rem' },
  vote: { value: '1.375rem' },
  // The title of a bottom sheet and of a dialog on a tablet (dialog-title below lg).
  sheet: { value: '1.0625rem' },
  // The voter page (docs/ui-guidelines.md, "Voter page"): an option's and a button's label, a question's title, the
  // greeting and a points value (`lead`), a one-time code's digit and a status line.
  ballot: {
    option: { value: '1.0625rem' },
    question: { value: '2rem' },
    lead: { value: '1.125rem' },
    code: { value: '1.625rem' },
    status: { value: '0.84375rem' },
    // A fold's count in the agenda's badge ("+4", board V4VoterWideLive 1b).
    fold: { value: '0.6875rem' },
  },
  // The headline sentence of a vote's turnout card from `lg` (`turnout-headline`).
  headline: { value: '2.125rem' },
})

// The app's four line heights: captions and figures, titles, running text (the guide's root, 1.45), long reads.
// Chakra's other step (`taller`) stays for its own recipes.
const lineHeights = defineTokens.lineHeights({
  shorter: { value: 1.2 },
  short: { value: 1.3 },
  // A name over its note, set tight as one block.
  stacked: { value: 1.25 },
  moderate: { value: 1.45 },
  // A page's and a vote's title: 1.1 from `md`, 1.15 on a phone.
  page: {
    DEFAULT: { value: 1.1 },
    touch: { value: 1.15 },
  },
  // Rows set on a fixed line (the boards): a row's title in a list (20px, 22px on a phone), a question's title in a
  // card (21px), a row's secondary line (18px, 20px on a phone) and a small label (17px).
  row: {
    title: { value: '1.25rem' },
    touch: { value: '1.375rem' },
    meta: { value: '1.125rem' },
    'meta-touch': { value: '1.25rem' },
    label: { value: '1.0625rem' },
  },
  question: { value: 1.08 },
  // The open question's title in its card on a question-by-question voter page (`ballot-open-title`).
  'open-question': { value: 1.25 },
  tall: { value: 1.6 },
  // The headline sentence of a vote's turnout card (`turnout-headline`).
  headline: { value: 1.12 },
})

// Tracking that falls between Chakra's letterSpacings steps: the body, and the tighter steps of larger type.
const letterSpacings = defineTokens.letterSpacings({
  none: { value: '0em' },
  body: { value: '-0.006em' },
  heading: {
    snug: { value: '-0.4px' },
    // A row's or a question's title (15px).
    row: { value: '-0.012em' },
    item: { value: '-0.015em' },
    section: { value: '-0.028em' },
    // A page title: -0.035em from `md`, -0.03em on a phone.
    page: {
      DEFAULT: { value: '-0.035em' },
      touch: { value: '-0.03em' },
    },
    question: { value: '-0.038em' },
    // The line under a vote's turnout headline (`turnout-line`).
    line: { value: '-0.02em' },
    // The open question's title in its card on a question-by-question vote (22px).
    open: { value: '-0.02em' },
  },
  voter: { value: '-0.008em' },
  quote: {
    tight: { value: '-0.3px' },
  },
})

const borderWidths = defineTokens.borderWidths({
  hairline: { value: '1px' },
  thick: { value: '2px' },
  // Hand-drawn focus rings (outline or box-shadow), as wide as Chakra's own.
  focusRing: { value: '{borderWidths.thick}' },
  // The ring of a checkbox or radio, and the filled ring that is a checked radio's mark.
  mark: { value: '1.5px' },
  radio: { value: '5px' },
})

const radii = defineTokens.radii({
  none: { value: '0rem' },
  xs: { value: '3px' },
  sm: { value: '4px' },
  md: { value: '6px' },
  lg: { value: '6px' },
  xl: { value: '12px' },
  '2xl': { value: '12px' },
  // The rounded ends of a 4px bar: a turnout track and its fill, a sheet's grab handle.
  bar: { value: '2px' },
  // A message's bubble and the note beside the sidebar; the flyout panel.
  note: { value: '8px' },
  panel: { value: '10px' },
  full: { value: '9999px' },
})

// `0` and `auto` are everyday values Chakra's scale lacks (it starts at 0.5), so they are tokens, not `[0]` /
// `[auto]` escapes; `auto` is what lets a margin push or centre.
// `dashboard.panel` lets a margin make room for the dashboard's side panel.
const spacing = defineTokens.spacing({
  '0': { value: '0' },
  auto: { value: 'auto' },
  // Gutter between a segmented control's track and its items.
  track: { value: '3px' },
  // The inner edge of a card from a tablet up (16px, spacing 4, on a phone): see the card recipe.
  card: { value: '22px' },
  // The foot of a question's head on the organiser's ballot (Papereta, from `md`): 16px less the hairline the first
  // option draws under it. A token, not a calc with a border width, so the stress theme moves it.
  paper: { value: '15px' },
  // The top of a one-line row in a card (Gestió's question lines, the empty page's legend) and of the legend's head.
  row: {
    DEFAULT: { value: '11px' },
    head: { value: '13px' },
  },
  // Between a question's title and the note under it.
  note: {
    DEFAULT: { value: '1px' },
    // A question's title to its note on the organiser's ballot (Papereta), from `lg`.
    paper: { value: '3px' },
  },
  // Between a filter chip's label and its count.
  chip: { value: '7px' },
  // A vote's turnout card from `lg`: the room above its bar.
  bar: { value: '30px' },
  // The card that says where a vote stands instead of the hero: its padding from `lg` and its footer's end.
  idle: {
    DEFAULT: { value: '26px' },
    end: { value: '13px' },
  },
  // How far below the top of the screen a confirm dialog sits: from `lg`, and on a tablet.
  dialog: {
    top: {
      DEFAULT: { value: '168px' },
      tablet: { value: '220px' },
    },
  },
  // Between the rows of a list that reads as one (the navigation from `lg`).
  seam: { value: '1px' },
  // A 1px nudge that drops a mark beside a label onto the label's first line (the voter's consent box uses it too).
  mark: { value: '1px' },
  dashboard: {
    panel: { value: '{sizes.dashboard.panel}' },
  },
  // Room a phone page keeps under its content for the bottom action bar (recipe `questionDock`).
  dock: { value: '110px' },
  // Above and below a row of the voter's numbered agenda (ui/StepRail), and under a menu's foot links.
  step: { value: '9px' },
  // The voter page: between the agenda rail and the column from `lg`, what a phone page keeps clear under its content
  // for the action bar (ui/ActionBar), and above a question's options below `lg`.
  ballot: {
    gutter: { value: '72px' },
    dock: {
      DEFAULT: { value: '150px' },
      // The bar of three buttons and its note at its tallest: a 320px screen, the longest locale's weighted-vote note
      // and three-line labels.
      stacked: { value: '331px' },
    },
    options: { value: '22px' },
    // Above the agenda list on the welcome screen: the same 22px.
    agenda: { value: '{spacing.ballot.options}' },
    // What keeps a `lead` column's text at the 560px measure inside the 600px column (sizes `ballot.column` less
    // `lead`). A token, not a calc of the two sizes, so the stress theme moves it.
    lead: { value: '40px' },
  },
})

// `0` and `auto` are likewise missing from Chakra's sizes.
const sizes = defineTokens.sizes({
  '0': { value: '0' },
  auto: { value: 'auto' },
  'cookies-consent': { value: '720px' },
  // The dashboard shell: the sidebar expanded and collapsed (from `lg`), the top bar and the navigation drawer that
  // replace it below `lg`, and the right side panel.
  dashboard: {
    menu: {
      expanded: { value: '240px' },
      collapsed: { value: '56px' },
    },
    topbar: { value: '52px' },
    drawer: { value: '296px' },
    panel: { value: '350px' },
  },
  // The square an organization's logo or initial sits on; `sm` in a desktop dropdown's row.
  tile: {
    DEFAULT: { value: '26px' },
    sm: { value: '22px' },
  },
  // The width of a navigation dropdown from `lg` and on a tablet: a picker of identities, and a panel of rows.
  dropdown: {
    identity: {
      DEFAULT: { value: '280px' },
      tablet: { value: '300px' },
    },
    panel: {
      DEFAULT: { value: '216px' },
      tablet: { value: '264px' },
    },
  },
  // A panel that flies out beside the control that opens it (help): its width and height, and the width of the note
  // that offers it.
  flyout: {
    DEFAULT: { value: '360px' },
    height: { value: '470px' },
    note: { value: '260px' },
  },
  // The status dot (7px).
  dot: { value: '7px' },
  // The four icon sizes (inline, control, feature, empty state). sm–lg are Chakra's Icon sizes, so
  // `boxSize='icon.md'` and `<Icon size='md'>` cannot drift apart.
  icon: {
    sm: { value: '{sizes.4}' },
    md: { value: '{sizes.5}' },
    lg: { value: '{sizes.6}' },
    xl: { value: '{sizes.12}' },
    // The chevron of a control that opens a menu ("More").
    chevron: { value: '15px' },
    // A mark inside a line of small text (a link's chevron).
    xs: { value: '13px' },
  },
  // The three page widths, read through ui/PageContainer: the public shell, then two narrower columns; `list` is
  // the votes list's column.
  content: {
    wide: { value: '1600px' },
    medium: { value: '1200px' },
    narrow: { value: '900px' },
    list: { value: '920px' },
  },
  // The measure of a lead paragraph under a card's title (an empty page, a vote waiting to open): 560px, 584px on a
  // tablet.
  lead: {
    DEFAULT: { value: '560px' },
    tablet: { value: '584px' },
  },
  // The side column beside the questions of a vote, on Gestió and Papereta.
  facts: { value: '392px' },
  // A card's footer that holds a button (the idle card's).
  actionbar: { value: '60px' },
  // An option's row on the organiser's ballot (Papereta): 42px from `md`, 48px on a phone.
  option: {
    DEFAULT: { value: '42px' },
    touch: { value: '{sizes.12}' },
  },
  // The empty mark before an option on that ballot: a rank box and a points box (`wide`), larger below `lg`.
  mark: {
    box: {
      DEFAULT: { value: '{sizes.6}' },
      touch: { value: '26px' },
    },
    wide: {
      DEFAULT: { value: '{sizes.9}' },
      touch: { value: '38px' },
    },
    // The voter's radio, checkbox and phase disc.
    ballot: { value: '22px' },
  },
  // The share column of a result bar ("69%"), right-aligned.
  results: {
    share: { value: '38px' },
    // The longest a question's turnout and result bars grow on a tablet.
    detail: { value: '520px' },
  },
  // A bar drawn as a line: the voter's step progress on the strip's bottom rule (Progress `line`).
  bar: {
    thin: { value: '3px' },
  },
  // The voter page: its column from `lg` (600px on every screen, beside the agenda rail or not), the rail, the
  // organisation's logo and the Vocdoni symbol in the top bar, the credit's row inside the phone's action bar, and a
  // one-time code's box (56 by 64; 48 by 58 below `md`).
  ballot: {
    column: { value: '600px' },
    rail: { value: '280px' },
    logo: { value: '30px' },
    symbol: { value: '22px' },
    credit: { value: '38px' },
    code: {
      width: {
        DEFAULT: { value: '{sizes.14}' },
        touch: { value: '{sizes.12}' },
      },
      height: {
        DEFAULT: { value: '{sizes.16}' },
        touch: { value: '58px' },
      },
    },
  },
  // Empty-state cards (no organizations, no results) and the leading column of a table that holds row actions.
  card: {
    empty: { value: '650px' },
  },
  table: {
    action: { value: '50px' },
  },
  // The leading column of a list row: a vote's state and its date.
  list: {
    label: {
      DEFAULT: { value: '112px' },
      tablet: { value: '104px' },
    },
    // The height of a list's empty or loading message, so a list with nothing yet does not collapse.
    placeholder: { value: '150px' },
  },
  // The width of a list's search field.
  search: { value: '330px' },
  // The column beside a list that filters it (ui/FacetList's rail): full width below `lg`.
  facets: { value: '220px' },
  // Square controls drawn by recipes: the voter page's taller button and link `icon-button`.
  control: {
    floating: { value: '44px' },
    'icon-link': { value: '30px' },
    // Fil's default control height, shared by buttons, inputs and selects.
    md: { value: '34px' },
    // The same control on a tablet (`md` up to `lg`) and on a phone, where it is a touch target.
    tablet: { value: '40px' },
    touch: { value: '44px' },
    // A row of a menu or a bottom sheet on a phone.
    row: { value: '52px' },
    // A phone's row that shows an identity (a tile, a name and a note).
    identity: { value: '60px' },
    // A segment of a menu's icon track from `lg`.
    segment: { value: '26px' },
    // A row that picks one of many (a language): from `lg` and on a phone.
    choice: {
      DEFAULT: { value: '30px' },
      touch: { value: '46px' },
    },
    // The voter's buttons and fields, at every width.
    ballot: { value: '52px' },
    // Minimum height of a textarea.
    area: { value: '76px' },
  },
  // Width of a confirm dialog (ui/ConfirmDialog): on a tablet and from `lg`. A bottom sheet below `md`.
  dialog: {
    tablet: { value: '440px' },
    desktop: { value: '460px' },
  },
  // Minimum height of ui/Loader's PageLoader, so a page with nothing yet does not collapse.
  loader: { value: '300px' },
  // The longest a turnout bar grows from `md`; on a phone it fills its column.
  turnout: {
    max: { value: '420px' },
  },
  // Width of the Vocdoni wordmark image; `credit` is its height in the voter page's "made with Vocdoni" line.
  wordmark: {
    DEFAULT: { value: '125px' },
    credit: { value: '13px' },
  },
  // The publish dialog (recipes/publishReview): its width from md up, and the height a step keeps between steps
  // so the dialog does not jump.
  'publish-review': {
    dialog: { value: '820px' },
    step: { value: '22rem' },
  },
})

const zIndex = defineTokens.zIndex({
  background: { value: 0 },
  contents: { value: 1 },
  sidebar: { value: 2 },
  topbar: { value: 3 },
  top: { value: 9999 },
  'public-header': { value: 30 },
  'dashboard-menu': { value: 100 },
})

// Chakra's durations have no zero; `visibility` needs one to flip at once while a delay holds the other end.
const durations = defineTokens.durations({
  instant: { value: '0s' },
})

// Two fades. `inactive` is content that cannot be used right now (a revoked key, a busy check, an unavailable
// option); `dimmed` is only de-emphasised and matches Chakra's own `_disabled` layer style (0.5).
// `outvoted` is a choice that lost a final tally; `opaque` undoes Chakra's
// `_disabled` fade on a control that draws its own unavailable look.
const opacity = defineTokens.opacity({
  inactive: { value: 0.6 },
  dimmed: { value: 0.5 },
  outvoted: { value: 0.4 },
  opaque: { value: 1 },
})

// A control shown but not available now (the button variant `off`): the plain arrow, not Chakra's `not-allowed`.
const cursor = defineTokens.cursor({
  unavailable: { value: 'default' },
})

const tokens = defineTokens({
  borderWidths,
  colors,
  cursor,
  durations,
  opacity,
  radii,
  sizes,
  spacing,
  zIndex,
  fonts,
  fontSizes,
  fontWeights,
  lineHeights,
  letterSpacings,
})

export default tokens
