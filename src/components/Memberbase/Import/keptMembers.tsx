import { useTranslation } from 'react-i18next'
import { useCachedMemberNames } from '~queries/members'
import { quotedList } from './quotedList'

// The job error the backend writes per member an upsert rollback or an undo left as it is, by its id
const KEPT_MEMBER = /^member (\S+) was edited after the import/

/** The ids of the members a job left as they are, from its errors. */
export const keptMemberIds = (errors: string[]) => errors.flatMap((error) => error.match(KEPT_MEMBER)?.[1] ?? [])

/** Whether a job's errors hold a note that is not a kept member, such as a census that could not be resized. */
export const hasOtherErrors = (errors: string[]) => errors.some((error) => !KEPT_MEMBER.test(error))

/**
 * The kept members' names from the member lists already loaded, or null when any of them has no cached name: the
 * caller then says how many there are instead.
 */
export const useKeptMemberNames = (ids: string[]) => {
  const namesById = useCachedMemberNames(ids)
  const names = ids.map((id) => namesById.get(id))
  return ids.length > 0 && names.every(Boolean) ? (names as string[]) : null
}

/** Says which members an undo left as they are: by name when they are all known, else by count. */
export const KeptMembers = ({ count, names }: { count: number; names: string[] | null }) => {
  const { t, i18n } = useTranslation()
  if (!names)
    return (
      <>
        {t('members.import.undone.kept_members', {
          count,
          formattedCount: count.toLocaleString(i18n.resolvedLanguage),
          defaultValue_one:
            '1 member was left as it is: it was edited after the import, is signed for in a vote, or duplicates a census voter.',
          defaultValue_other:
            '{{formattedCount}} members were left as they are: each was edited after the import, is signed for in a vote, or duplicates a census voter.',
        })}
      </>
    )
  return (
    <>
      {t('members.import.undone.kept_named', {
        defaultValue:
          'These members were left as they are, each edited after the import, signed for in a vote, or duplicating a census voter:',
      })}{' '}
      {/* ph-no-capture: the names are personal */}
      <span className='ph-no-capture'>{quotedList(t, i18n.resolvedLanguage, names)}</span>
    </>
  )
}
