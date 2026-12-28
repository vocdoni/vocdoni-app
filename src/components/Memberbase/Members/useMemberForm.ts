import { hashMemberPassword } from '@vocdoni/api-client'
import { useOrganization } from '@vocdoni/react-components'
import { createElement, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import {
  censusGrowthPaymentErrorMessage,
  paymentErrorToastOptions,
  type CensusGrowthCheckoutTarget,
} from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useToast } from '~components/Toast'
import { useAllGroups, useUpdateGroup } from '~src/queries/groups'
import { Member, useAddMembers, useEditMember, useInvalidateMembers, useRefetchMemberList } from '~src/queries/members'
import { isValidMemberPassword } from '~utils/member-password'
import { clearMemberDraft, saveMemberDraft, takeMemberDraft } from './memberDraft'
import { useCensusParam } from './membersNavigation'
import { useTable } from '../TableProvider'
import { useCensusWriteErrorToast } from '../useCensusWriteErrorToast'

type MemberFormData = Record<string, string>

type CensusJoin = { joined: boolean; error?: Error }

type UseMemberFormOptions = {
  // Edit mode when set: the form shows this member and sends only what changed
  member?: Partial<Member> | null
  // Only the members list's add form reopens a member refused for lack of voter places
  restoreDraft?: boolean
  // The list is searched or filtered, so the new member may not show in it
  narrowed?: boolean
  // Label ids given to the new member, when it is added
  labels?: string[]
  // Ticks the labels of a reopened draft, as the labels are the form's own state
  onDraftLabels?: (labelIds: string[]) => void
  onDone: () => void
}

const stringifyObjectValues = (obj: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(obj).map(([key, value]) => [key, value === undefined || value === null ? '' : value.toString()])
  )

export const useMemberForm = ({
  member = null,
  restoreDraft = false,
  narrowed = false,
  labels,
  onDraftLabels,
  onDone,
}: UseMemberFormOptions) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const showCensusWriteError = useCensusWriteErrorToast()
  const restoredRef = useRef(false)
  const { columns, isFetching: isListFetching } = useTable()
  const addMember = useAddMembers()
  const editMember = useEditMember()
  const updateGroup = useUpdateGroup()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()
  const refetchMemberList = useRefetchMemberList()
  // A member added from a census joins it
  const { censusId } = useCensusParam()
  // The title only, from the groups list: a census fetch would load every member of it for each form opened
  const { data: groups } = useAllGroups()
  const census = groups?.censuses.find((group) => group.id === censusId)
  const [isRefreshing, setRefreshing] = useState(false)
  const [listSettled, setListSettled] = useState(false)
  // The stored phone is never returned, so the field starts blank and cannot show a clear as a
  // change; track edits to it explicitly so emptying it still reaches the API.
  const [phoneEdited, setPhoneEdited] = useState(false)
  const hadPhone = !!member?.phone
  // Same for the password, which is never returned at all: only whether there is one.
  const [passwordEdited, setPasswordEdited] = useState(false)
  const hadPassword = !!member?.hasPassword
  // The national ID is masked like the phone: blank until retyped, so it is sent only when edited.
  const [nationalIdEdited, setNationalIdEdited] = useState(false)
  const hadNationalId = !!member?.nationalId
  // A refused add reopened from memory (see memberDraft.ts): its password is sent as this hash until retyped
  const [keptPasswordHash, setKeptPasswordHash] = useState<string>()
  const [autoSubmit, setAutoSubmit] = useState(false)
  // Hashing the password runs before the request, so the mutation's pending state alone is too late
  const [isHashing, setIsHashing] = useState(false)
  // A ref, not the state: a second submit can land before the state update has rendered
  const hashGuard = useRef(false)

  const defaultValues: MemberFormData = useMemo(() => Object.fromEntries(columns.map((col) => [col.id, ''])), [columns])

  const methods = useForm({ defaultValues })
  const formId = useId()
  // read during render so react-hook-form tracks it
  const { dirtyFields } = methods.formState
  const isEdit = Boolean(member)
  const isSubmitting = (isEdit ? editMember.isPending : addMember.isPending) || isHashing || isRefreshing

  const errorToastMessage = isEdit
    ? t('memberbase.edit_member.error', { defaultValue: 'Error updating member.' })
    : t('memberbase.add_member.error', { defaultValue: 'Error adding member.' })

  const fieldValidations: Record<string, any> = {
    name: {
      // An import takes a surname alone, so an edit may clear the name only while a surname is left
      validate: (value: string) => {
        if (value?.trim()) return true
        if (!isEdit)
          return t('form.member.error.name_required', { defaultValue: 'Type the name. It is the only detail needed.' })
        return (
          !!methods.getValues('surname')?.trim() ||
          t('form.member.error.name_or_surname', {
            defaultValue: 'Type the name or the surname. One of them is needed.',
          })
        )
      },
    },
    // A surname typed after a refused save clears the name's error at once
    surname: { deps: 'name' },
    email: {
      pattern: {
        value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        message: t('form.member.error.invalid_email', { defaultValue: 'Invalid email address' }),
      },
    },
    phone: {
      pattern: {
        value: /^\+?[1-9]\d{7,14}$/,
        message: t('form.member.error.invalid_phone', { defaultValue: 'Invalid phone number' }),
      },
    },
    password: {
      // Empty stays allowed: no password on add, an explicit clear on edit.
      validate: (value: string) =>
        !value?.trim() ||
        isValidMemberPassword(value) ||
        t('form.member.error.password_requirements', {
          defaultValue: 'Use at least 6 characters, including a letter and a number.',
        }),
    },
    birthDate: {
      validate: (value: string) => {
        if (!value) return true
        const selectedDate = new Date(value)
        const now = new Date()

        return (
          selectedDate <= now ||
          t('form.member.error.invalid_birth_date', { defaultValue: 'Birth date cannot be in the future' })
        )
      },
    },
  }

  // Edit mode: a new member (or a fresh mount) resets the form; a refetch of the same member
  // refreshes only the fields the user has not touched.
  const syncedMemberId = useRef<string | null>(null)
  useEffect(() => {
    if (!member) return
    const isNewSession = syncedMemberId.current !== member.id
    syncedMemberId.current = member.id

    const { hasPassword: _hasPassword, ...cleanMember } = member
    if (member.phone) {
      cleanMember.phone = ''
    }
    if (member.nationalId) {
      cleanMember.nationalId = ''
    }
    // the API omits emptied fields; fall back to blanks so a stale value is not left on screen
    const values = { ...defaultValues, ...stringifyObjectValues(cleanMember) }
    if (isNewSession) {
      setPhoneEdited(false)
      setPasswordEdited(false)
      setNationalIdEdited(false)
      methods.reset(values)
    } else {
      // errors on fields the user has not touched describe a value that was just replaced
      const staleErrors = Object.keys(methods.formState.errors).filter((key) => !methods.getFieldState(key).isDirty)
      methods.reset(values, { keepDirtyValues: true, keepErrors: true, keepIsSubmitted: true, keepSubmitCount: true })
      methods.clearErrors(staleErrors)
      // an edited field that now matches the refetched value is no longer a change
      Object.entries(values).forEach(([key, value]) => {
        if (methods.getFieldState(key).isDirty && methods.getValues(key) === value) {
          methods.resetField(key, { defaultValue: value })
        }
      })
    }
  }, [member])

  // Reopens the refused member once per mount (StrictMode included); a bought one is sent again right away
  useEffect(() => {
    const address = organization?.address
    if (!restoreDraft || isEdit || restoredRef.current || !address) return
    const draft = takeMemberDraft(address, censusId)
    if (!draft) return
    restoredRef.current = true
    // Kept as the defaults, the restored values would not count as unsaved: Escape and the blocker would let them go
    methods.reset({ ...defaultValues, ...draft.values }, { keepDefaultValues: true })
    setPasswordEdited(false)
    setKeptPasswordHash(draft.passwordHash)
    if (draft.labelIds) onDraftLabels?.(draft.labelIds)
    setAutoSubmit(draft.bought)
  }, [restoreDraft, organization?.address, censusId])

  const phoneWillBeRemoved = hadPhone && phoneEdited && !methods.watch('phone')
  const passwordWillBeRemoved = hadPassword && passwordEdited && !methods.watch('password')?.trim()
  const nationalIdWillBeRemoved = hadNationalId && nationalIdEdited && !methods.watch('nationalId')
  const hasKeptPassword = !!keptPasswordHash && !methods.watch('password')?.trim()
  // An emptied stored phone, password or national ID is a change react-hook-form does not see
  const hasChanges =
    methods.formState.isDirty ||
    (hadPhone && phoneEdited) ||
    (hadPassword && passwordEdited) ||
    (hadNationalId && nationalIdEdited)

  // Add starts the next open from the defaults, not the reopened draft. Edit resets to the member as last
  // loaded; the refetch brings the saved values.
  const closeSaved = () => {
    if (isEdit) methods.reset()
    else methods.reset(defaultValues)
    setPhoneEdited(false)
    setPasswordEdited(false)
    setNationalIdEdited(false)
    setKeptPasswordHash(undefined)
    setListSettled(false)
    setRefreshing(false)
    onDone()
  }

  // The refetch settled and the list stopped fetching: the render that holds the new member is this one, so the
  // row closes with no empty state in between and without a timer.
  useEffect(() => {
    if (listSettled && !isListFetching) closeSaved()
  }, [listSettled, isListFetching])

  const onSubmit = async (data: Partial<Member>) => {
    const { id, memberNumber, name, surname, email, phone, nationalId, birthDate, weight, password } = data

    const memberPayload: Partial<Member> = stringifyObjectValues({
      id,
      memberNumber,
      name,
      surname,
      email,
      phone,
      nationalId,
      birthDate,
      weight,
    })

    const handleSuccess = async (addedId?: string) => {
      // The member is in: a refused one kept for buying must not reopen once it is added
      if (!isEdit) clearMemberDraft()
      if (isEdit) {
        void invalidateMembers()
        toast({
          title: t('memberbase.edit_member.success', { defaultValue: 'Member updated successfully!' }),
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
        closeSaved()
        return
      }
      // Busy from here until the list is on screen: the census write comes before the refetch
      setRefreshing(true)
      const join: CensusJoin = censusId ? await joinCensus(addedId) : { joined: true }
      // After the census write: a list read started before it would not hold the member, and the refetch below joins it
      void invalidateMembers()
      if (join.joined) {
        toast({
          // ph-no-capture: the add title names the member, which session replays must not record.
          title: createElement(
            'span',
            { className: 'ph-no-capture' },
            t('memberbase.add_member.success', {
              defaultValue: 'You added {{name}}.',
              name: [name, surname].filter(Boolean).join(' '),
            })
          ),
          description: narrowed
            ? t('memberbase.add_member.success_hidden', {
                defaultValue: 'If you do not see them, clear the search or the filters.',
              })
            : undefined,
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
      } else {
        // ph-no-capture: the title names the member, as the success toast's does
        const title = createElement(
          'span',
          { className: 'ph-no-capture' },
          census?.title
            ? t('members.new.census_add_failed', {
                defaultValue: 'You added {{name}}, but not to “{{census}}”.',
                name: [name, surname].filter(Boolean).join(' '),
                census: census.title,
              })
            : t('members.new.census_add_failed_unnamed', {
                defaultValue: 'You added {{name}}, but not to this census.',
                name: [name, surname].filter(Boolean).join(' '),
              })
        )
        if (join.error) {
          showCensusWriteError(join.error, title)
        } else {
          toast({ title, type: 'warning', duration: 5000, isClosable: true })
        }
      }
      // Add keeps the row until the refetched list is on screen (see the effect below), or it would flash the empty
      // state. Only the list is awaited; if it fails, the add still went through and the list shows its own error.
      try {
        await refetchMemberList()
        setListSettled(true)
      } catch {
        closeSaved()
      }
    }

    // The member is in the census once the census write lands. Without an id to add, it is not.
    // The error is kept so the toast can say why the census refused the member.
    const joinCensus = async (addedId?: string): Promise<CensusJoin> => {
      if (!censusId || !addedId) return { joined: false }
      try {
        await updateGroup.mutateAsync({ groupId: censusId, body: { addMembers: [addedId] } })
        return { joined: true }
      } catch (error) {
        return { joined: false, error: error as Error }
      }
    }

    // The password as it was sent (its hash), for the draft a refused add keeps
    let sentPasswordHash: string | undefined
    const handleError = (error: Error) => {
      const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
      const address = organization?.address
      // Add mode keeps the refused member for the census checkout, in memory only (see memberDraft.ts)
      const keepDraft =
        !isEdit && address
          ? (target: CensusGrowthCheckoutTarget) => {
              const { password: _password, ...values } = data
              saveMemberDraft({
                organization: address,
                processId: target.processId,
                censusId: censusId ?? undefined,
                values: stringifyObjectValues(values),
                passwordHash: sentPasswordHash,
                labelIds: labels,
              })
            }
          : undefined
      toast({
        title: errorToastMessage,
        description: paymentMessage ?? error.message,
        type: 'error',
        duration: 3000,
        isClosable: true,
        action: keepDraft ? buyRoomAction(error, keepDraft) : buyRoomAction(error),
        ...(paymentMessage ? paymentErrorToastOptions : {}),
      })
    }

    // The plaintext never leaves the browser: a typed password is sent as its hash, and an emptied
    // one as '' (which clears the stored password). Untouched, it is left out and kept.
    const trimmedPassword = password?.trim() ?? ''
    if (trimmedPassword) {
      if (hashGuard.current) return
      hashGuard.current = true
      setIsHashing(true)
      try {
        sentPasswordHash = await hashMemberPassword(organization?.address ?? '', trimmedPassword)
        memberPayload.password = sentPasswordHash
      } catch (error) {
        handleError(error instanceof Error ? error : new Error(String(error)))
        return
      } finally {
        hashGuard.current = false
        setIsHashing(false)
      }
    } else if (!isEdit && keptPasswordHash) {
      // A reopened draft is sent again with the password it was refused with, unless one is typed
      sentPasswordHash = keptPasswordHash
      memberPayload.password = keptPasswordHash
    } else if (isEdit && hadPassword && passwordEdited) {
      memberPayload.password = ''
    }

    if (isEdit) {
      const memberId = member?.id || id

      if (!memberId) {
        toast({
          title: errorToastMessage,
          description: t('memberbase.edit_member.missing_id', { defaultValue: 'Missing member id for update.' }),
          type: 'error',
          duration: 3000,
          isClosable: true,
        })
        return
      }

      // Send only what the user changed: the API keeps a field left out and clears one sent empty.
      // An untouched phone or national ID is blank in the form (neither is returned in plaintext), so it
      // must be left out rather than sent empty. The password is in the payload only when it changed.
      const changes = Object.fromEntries(
        Object.entries(memberPayload).filter(
          ([key]) =>
            key === 'password' ||
            (key !== 'id' &&
              (dirtyFields[key] ||
                (key === 'phone' && hadPhone && phoneEdited) ||
                (key === 'nationalId' && hadNationalId && nationalIdEdited)))
        )
      )

      if (Object.keys(changes).length === 0) {
        onDone()
        return
      }

      editMember.mutate(
        { id: memberId, ...changes },
        {
          onSuccess: () => handleSuccess(),
          onError: handleError,
        }
      )
      return
    }

    addMember.mutate(
      { members: [memberPayload], labels },
      {
        onSuccess: ({ memberIds }) => handleSuccess(memberIds?.[0]),
        onError: handleError,
      }
    )
  }

  // A save runs its number check before it submits, so isSubmitting does not cover that wait. Shared by the
  // buttons and the bought draft's resend, so a second submit during the wait is refused.
  const [saving, setSaving] = useState(false)
  const saveInFlight = useRef(false)
  // onBeforeSubmit runs only when the save starts, so a refused second submit changes nothing
  const submitOnce = (onBeforeSubmit?: () => void) => {
    if (saveInFlight.current || isSubmitting) return
    saveInFlight.current = true
    setSaving(true)
    onBeforeSubmit?.()
    void methods
      .handleSubmit(onSubmit)()
      .finally(() => {
        saveInFlight.current = false
        setSaving(false)
      })
  }

  // After the render that holds the kept password, so onSubmit sends it
  useEffect(() => {
    if (!autoSubmit) return
    setAutoSubmit(false)
    submitOnce()
  }, [autoSubmit])

  return {
    member,
    columns,
    methods,
    formId,
    onSubmit,
    isEdit,
    isSubmitting,
    saving,
    submitOnce,
    isSaving: () => saveInFlight.current,
    hasChanges,
    fieldValidations,
    hadPhone,
    hadPassword,
    hadNationalId,
    hasKeptPassword,
    phoneWillBeRemoved,
    passwordWillBeRemoved,
    nationalIdWillBeRemoved,
    setPhoneEdited,
    setPasswordEdited,
    setNationalIdEdited,
  }
}

export type MemberForm = ReturnType<typeof useMemberForm>
