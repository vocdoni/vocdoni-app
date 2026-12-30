// Every timing of the voter page lives here (spec D5, audit F8), except the process poll, which the SDK owns.
/** The clock tick the voter page re-renders on while nothing else changes. */
export const VOTER_POLL_MS = 30_000
/** Each tab spreads its intervals by up to this share, so a room of voters does not poll in step. */
export const VOTER_JITTER = 0.2
/**
 * How long `checking` waits for the SDK's per-question state after the membership check answered, before sending the
 * voter back to identification.
 */
export const VOTER_STATE_GRACE_MS = 20_000
/** The membership check's first retry while it fails for another reason than an expired session. */
const VOTER_CHECK_RETRY_MS = 5_000
/** Its ceiling: each failure doubles the wait up to this (gate F5). */
const VOTER_CHECK_RETRY_MAX_MS = 60_000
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

/** A per-tab factor in [1 - VOTER_JITTER, 1 + VOTER_JITTER] from a number in [0, 1). */
export const jitterFactor = (random: number): number => 1 + (random * 2 - 1) * VOTER_JITTER

/**
 * The wait before the next membership check after `failures` failed ones in a row (gate F5): doubling from
 * `VOTER_CHECK_RETRY_MS` up to `VOTER_CHECK_RETRY_MAX_MS`, times the tab's own `factor` (`jitterFactor`), so the tabs
 * of a room do not retry in step. The same input gives the same number: the query observer works the interval out
 * again on every render and restarts its timer when the number differs, so a number drawn per call would never let a
 * wait longer than the gap between two renders finish (gate-2 N1).
 */
export const checkRetryDelay = (failures: number, factor = 1): number =>
  Math.round(
    Math.min(VOTER_CHECK_RETRY_MAX_MS, VOTER_CHECK_RETRY_MS * 2 ** Math.min(Math.max(failures - 1, 0), 6)) * factor
  )
