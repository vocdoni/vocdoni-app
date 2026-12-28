import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type DuplicateLookup,
  useFetchMemberDuplicates,
  useMemberDuplicates,
  useNextMemberNumber,
} from '~src/queries/member-imports'
import type { Member } from '~src/queries/members'
import { memberAlias } from './memberAlias'
import type { MemberForm } from './useMemberForm'

const LOOKUP_DELAY_MS = 300

type CheckedField = 'memberNumber' | 'email' | 'nationalId'

// What the new member's form shows and blocks from the members already there. Lookups run after a blur, once the
// typing has paused. A failed lookup says nothing and blocks nothing.
export const useNewMemberChecks = (methods: MemberForm['methods'], isSaving: () => boolean) => {
  const { t } = useTranslation()
  const nextNumber = useNextMemberNumber()
  const fetchDuplicates = useFetchMemberDuplicates()
  const [lookup, setLookup] = useState<DuplicateLookup>({})
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const duplicates = useMemberDuplicates(lookup, Object.values(lookup).some(Boolean))

  useEffect(() => () => clearTimeout(timer.current), [])

  // Reads the values when the timer fires, so a value changed in the meantime (Use it) is the one looked up
  const onBlur = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const values = methods.getValues()
      const trimmed = (field: CheckedField) => values[field]?.trim() || undefined
      setLookup({
        memberNumber: trimmed('memberNumber'),
        email: trimmed('email'),
        nationalId: trimmed('nationalId'),
      })
    }, LOOKUP_DELAY_MS)
  }

  // The member that a value duplicates. Nothing while the value has changed since it was looked up.
  const duplicateOf = (field: CheckedField, value: string | undefined) => {
    const trimmed = value?.trim()
    if (!trimmed || lookup[field] !== trimmed) return undefined
    return duplicates.data?.duplicates.find((item) => item.matchedBy.includes(field))?.member
  }

  // Watched, so the hints follow the typing: a changed value stops matching its lookup
  const values = methods.watch()
  const numberMember = duplicateOf('memberNumber', values.memberNumber)
  const emailMember = duplicateOf('email', values.email)
  const nationalIdMember = duplicateOf('nationalId', values.nationalId)

  const numberTakenMessage = (number: string, member: Member) =>
    t('members.new.number_taken', {
      defaultValue: '{{number}} is already the number of {{name}}.',
      number,
      name: memberAlias(member),
    })

  return {
    onBlur,
    // The field error after a blur; the save checks the number again, awaited, in validateNumber
    numberTakenMessage: numberMember ? numberTakenMessage(values.memberNumber.trim(), numberMember) : undefined,
    // Awaited on submit, so a save that comes before the blur lookup (Enter in the field) is still blocked.
    // A failed lookup lets the save through. Typing checks only the blur lookup, so it does not post per keystroke.
    validateNumber: async (value: string) => {
      const number = value?.trim()
      if (!number) return true
      if (!isSaving()) {
        const typed = duplicateOf('memberNumber', number)
        return typed ? numberTakenMessage(number, typed) : true
      }
      try {
        const lookupNumber: DuplicateLookup = { memberNumber: number }
        const { duplicates: found } = await fetchDuplicates(lookupNumber)
        const member = found.find((item) => item.matchedBy.includes('memberNumber'))?.member
        return member ? numberTakenMessage(number, member) : true
      } catch {
        return true
      }
    },
    emailHint: emailMember
      ? t('members.new.email_taken', {
          defaultValue: '{{name}} already has this email.',
          name: memberAlias(emailMember),
        })
      : undefined,
    nationalIdHint: nationalIdMember
      ? t('members.new.national_id_taken', {
          defaultValue: '{{name}} already has this ID number.',
          name: memberAlias(nationalIdMember),
        })
      : undefined,
    // The next free number, while it is known; undefined when loading or when the lookup fails
    nextNumber: nextNumber.data?.memberNumber,
    // The primary button says so when the member may already be in the list
    isAnotherMember: !!emailMember || !!nationalIdMember,
  }
}

export type NewMemberChecks = ReturnType<typeof useNewMemberChecks>
