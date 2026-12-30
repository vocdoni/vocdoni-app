// Every timing of the voter page lives here (spec D5, audit F8), except the process poll, which the SDK owns.
/** The clock tick the voter page re-renders on while nothing else changes. */
export const VOTER_POLL_MS = 30_000
/**
 * How long "Vote" stays off after it appears: on a phone it sits where the tap that brought it landed, so the second
 * tap of a double tap must never cast.
 */
export const VOTER_CAST_ARM_MS = 800
/**
 * A device clock further than this from the server's is not used to close the vote (gate F4): the stored status,
 * polled, closes it. The page data's instant is at most a minute old (the HTML cache), so this leaves a margin.
 */
export const VOTER_CLOCK_TOLERANCE_MS = 120_000
