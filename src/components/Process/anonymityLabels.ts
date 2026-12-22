import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'

export type AnonymityLabels = {
  title: string
  short: string
  description: string
}

/**
 * The two voter-anonymity modes, as the organizer and the voter see them.
 *
 * Both are backed by the same CSP census; the difference is whether the CSP
 * blind-signs a ballot it cannot read (`CensusSpec.anonymous`). Kept in one
 * module so the screens that show them cannot drift apart — the whole feature
 * rests on the two terms meaning the same thing everywhere.
 *
 * The description sentences share their first half on purpose: what is true
 * of both modes (nobody sees who voted what) is said the same way, so the only
 * thing left to read is the difference.
 *
 * Deliberately never says "secret": ballot secrecy (`secretUntilTheEnd`) is a
 * different setting, and conflating the two is the confusion this wording
 * exists to prevent. See the glossaries in `src/i18n/contexts/`.
 *
 * `title` is the full label ("Anonymous vote" / "Private vote") for cards and
 * summaries, `short` the one-word form for tight rows, and `description` the one
 * sentence that explains the mode. Use {@link useAnonymityLabels} from a component.
 */
export const getAnonymityLabels = (t: TFunction, anonymous?: boolean): AnonymityLabels =>
  anonymous
    ? {
        title: t('process.anonymity.anonymous.title', { defaultValue: 'Anonymous vote' }),
        short: t('process.anonymity.anonymous.short', { defaultValue: 'Anonymous' }),
        description: t('process.anonymity.anonymous.description', {
          defaultValue: 'Nobody sees who voted what, and no vote can be traced back to a voter.',
        }),
      }
    : {
        title: t('process.anonymity.private.title', { defaultValue: 'Private vote' }),
        short: t('process.anonymity.private.short', { defaultValue: 'Private' }),
        description: t('process.anonymity.private.description', {
          defaultValue: 'Nobody sees who voted what, but a vote could still be traced back to a voter.',
        }),
      }

/** {@link getAnonymityLabels} bound to the active translation. */
export const useAnonymityLabels = (anonymous?: boolean): AnonymityLabels => {
  const { t } = useTranslation()

  return getAnonymityLabels(t, anonymous)
}
