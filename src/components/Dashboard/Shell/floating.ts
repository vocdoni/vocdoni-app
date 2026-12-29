// How far, in px, the boards set the frame's floating layers from what opens them: positioning options take numbers, not
// tokens.

/** The sidebar's menus, from their buttons. */
export const SIDEBAR_MENU_GAP = 6
/** The top bar's: both end up some 50px from the top of the screen, under buttons 40px and 44px high. */
export const TOP_BAR_ORGANIZATION_GAP = 4
export const TOP_BAR_ACCOUNT_GAP = 2.5

// From the sidebar's rows to what floats beside them.
const BESIDE_ROW = 14
/** The help panel; its foot drops below the row's. */
export const HELP_PANEL_OFFSET = { mainAxis: BESIDE_ROW, crossAxis: 12 }
/** The size of the arrow of the tooltip's `callout` (recipes/tooltip.ts), half of which the positioner adds to a gap. */
export const CALLOUT_ARROW = 9
export const HELP_NUDGE_GAP = BESIDE_ROW - CALLOUT_ARROW / 2
