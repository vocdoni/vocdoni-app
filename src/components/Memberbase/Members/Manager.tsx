import {
  Button,
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  FieldHelperText as FormHelperText,
  FieldLabel as FormLabel,
  Input,
  NumberInput,
  Stack,
  useDisclosure,
} from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { hashMemberPassword } from '@vocdoni/api-client'
import { useOrganization } from '@vocdoni/react-components'
import { cloneElement, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import {
  censusGrowthPaymentErrorMessage,
  paymentErrorToastOptions,
  type CensusGrowthCheckoutTarget,
} from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useToast } from '~components/Toast'
import { PanelDrawer } from '~components/ui/Drawer'
import { QueryKeys } from '~src/queries/keys'
import { Member, useAddMembers, useEditMember } from '~src/queries/members'
import { isValidMemberPassword } from '~utils/member-password'
import { saveMemberDraft, takeMemberDraft } from './memberDraft'
import { useTable } from '../TableProvider'

type MemberFormData = Record<string, string>

type MemberManagerProps = {
  control?: React.ReactElement<Record<string, unknown>>
  member?: Partial<Member> | null
  open?: boolean
  onOpenChange?: (open: boolean) => void
  // Only the members list's add form reopens a member refused for lack of voter places
  restoreDraft?: boolean
}

type TriggerEvent = {
  defaultPrevented?: boolean
}

const stringifyObjectValues = (obj: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(obj).map(([key, value]) => [key, value === undefined || value === null ? '' : value.toString()])
  )

export const MemberManager = ({
  control,
  member = null,
  open: controlledOpen,
  onOpenChange,
  restoreDraft = false,
}: MemberManagerProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { open: disclosureOpen, onOpen, onClose } = useDisclosure()
  const btnRef = useRef(null)
  const { columns } = useTable()
  const addMember = useAddMembers()
  const editMember = useEditMember()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()
  // The stored phone is never returned, so the field starts blank and cannot show a clear as a
  // change; track edits to it explicitly so emptying it still reaches the API.
  const [phoneEdited, setPhoneEdited] = useState(false)
  const hadPhone = !!member?.phone
  // Same for the password, which is never returned at all: only whether there is one.
  const [passwordEdited, setPasswordEdited] = useState(false)
  const hadPassword = !!member?.hasPassword
  // A refused add reopened from memory (see memberDraft.ts): its password is sent as this hash until retyped
  const [keptPasswordHash, setKeptPasswordHash] = useState<string>()
  const [fromDraft, setFromDraft] = useState(false)
  const [autoSubmit, setAutoSubmit] = useState(false)
  const restoredRef = useRef(false)

  const defaultValues: MemberFormData = useMemo(() => Object.fromEntries(columns.map((col) => [col.id, ''])), [columns])

  const methods = useForm({ defaultValues })
  const formId = useId()
  // read during render so react-hook-form tracks it
  const { dirtyFields } = methods.formState
  const isControlled = typeof controlledOpen === 'boolean'
  const isOpen = isControlled ? controlledOpen : disclosureOpen

  const openDrawer = () => {
    if (isControlled) {
      onOpenChange?.(true)
      return
    }
    onOpen()
  }

  const closeDrawer = () => {
    if (isControlled) {
      onOpenChange?.(false)
      return
    }
    onClose()
  }

  const isEdit = Boolean(member)
  const isSubmitting = isEdit ? editMember.isPending : addMember.isPending

  const title = isEdit
    ? t('memberbase.edit_member.title', { defaultValue: 'Edit Member' })
    : t('memberbase.add_member.title', { defaultValue: 'Add Member' })

  const description = isEdit
    ? t('memberbase.edit_member.description', { defaultValue: 'Edit the member details below.' })
    : t('memberbase.add_member.description', { defaultValue: 'Fill in the member details below.' })

  const successToastMessage = isEdit
    ? t('memberbase.edit_member.success', { defaultValue: 'Member updated successfully!' })
    : t('memberbase.add_member.success', { defaultValue: 'Member added successfully!' })

  const errorToastMessage = isEdit
    ? t('memberbase.edit_member.error', { defaultValue: 'Error updating member.' })
    : t('memberbase.add_member.error', { defaultValue: 'Error adding member.' })

  const fieldValidations: Record<string, any> = {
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

  /**
   * Syncs the form values with the selected member (edit mode only).
   *
   * The form is fully reset when the drawer opens or the selected member changes, so edits
   * abandoned with Cancel are discarded. When fresh data for the same member arrives while the
   * drawer is open, only the fields the user has not touched are refreshed.
   */
  const syncedMemberId = useRef<string | null>(null)
  useEffect(() => {
    if (!member || !isOpen) {
      syncedMemberId.current = null
      return
    }
    const isNewSession = syncedMemberId.current !== member.id
    syncedMemberId.current = member.id

    const { hasPassword: _hasPassword, ...cleanMember } = member
    if (member.phone) {
      cleanMember.phone = ''
    }
    // the API omits emptied fields; fall back to blanks so a stale value is not left on screen
    const values = { ...defaultValues, ...stringifyObjectValues(cleanMember) }
    if (isNewSession) {
      setPhoneEdited(false)
      setPasswordEdited(false)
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
  }, [member, isOpen])

  // Reopens the refused member once per mount (StrictMode included); a bought one is sent again right away
  useEffect(() => {
    const address = organization?.address
    if (!restoreDraft || isEdit || restoredRef.current || !address) return
    const draft = takeMemberDraft(address)
    if (!draft) return
    restoredRef.current = true
    methods.reset({ ...defaultValues, ...draft.values })
    setPasswordEdited(false)
    setKeptPasswordHash(draft.passwordHash)
    setFromDraft(true)
    openDrawer()
    setAutoSubmit(draft.bought)
  }, [restoreDraft, organization?.address])

  const phoneWillBeRemoved = hadPhone && phoneEdited && !methods.watch('phone')
  const passwordWillBeRemoved = hadPassword && passwordEdited && !methods.watch('password')?.trim()
  const hasKeptPassword = !!keptPasswordHash && !methods.watch('password')?.trim()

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

    const handleSuccess = () => {
      toast({
        title: successToastMessage,
        type: 'success',
        duration: 3000,
        isClosable: true,
      })
      // Add starts the next open from the defaults, not the reopened draft. Edit resets to the member as last
      // loaded; the refetch brings the saved values.
      if (isEdit) methods.reset()
      else methods.reset(defaultValues)
      setPhoneEdited(false)
      setPasswordEdited(false)
      setKeptPasswordHash(undefined)
      setFromDraft(false)
      queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.members(organization?.address),
        exact: false,
      })
      closeDrawer()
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
                values: stringifyObjectValues(values),
                passwordHash: sentPasswordHash,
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
      try {
        sentPasswordHash = await hashMemberPassword(organization?.address ?? '', trimmedPassword)
        memberPayload.password = sentPasswordHash
      } catch (error) {
        handleError(error instanceof Error ? error : new Error(String(error)))
        return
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
      // An untouched phone is blank in the form (it is never returned in plaintext), so it must
      // be left out rather than sent empty. The password is in the payload only when it changed.
      const changes = Object.fromEntries(
        Object.entries(memberPayload).filter(
          ([key]) =>
            key === 'password' || (key !== 'id' && (dirtyFields[key] || (key === 'phone' && hadPhone && phoneEdited)))
        )
      )

      if (Object.keys(changes).length === 0) {
        closeDrawer()
        return
      }

      editMember.mutate(
        { id: memberId, ...changes },
        {
          onSuccess: handleSuccess,
          onError: handleError,
        }
      )
      return
    }

    addMember.mutate([memberPayload], {
      onSuccess: handleSuccess,
      onError: handleError,
    })
  }

  // After the render that holds the kept password, so onSubmit sends it
  useEffect(() => {
    if (!autoSubmit) return
    setAutoSubmit(false)
    void methods.handleSubmit(onSubmit)()
  }, [autoSubmit])

  const handleClose = () => {
    methods.clearErrors()
    if (fromDraft) {
      methods.reset(defaultValues)
      setKeptPasswordHash(undefined)
      setFromDraft(false)
    }
    closeDrawer()
  }

  const controlProps = (control?.props || {}) as {
    onClick?: (event: TriggerEvent) => void
  }

  const onClick = (event: TriggerEvent) => {
    controlProps.onClick?.(event)
    if (!event?.defaultPrevented) openDrawer()
  }

  return (
    <FormProvider {...methods}>
      {control && cloneElement(control, { ref: btnRef, onClick })}
      <PanelDrawer
        open={isOpen}
        placement='end'
        onOpenChange={({ open }) => (!open ? handleClose() : undefined)}
        finalFocusEl={btnRef ? () => btnRef.current : undefined}
        size='sm'
        title={title}
        description={description}
        footer={
          <>
            <Button variant='outline' onClick={handleClose}>
              {t('memberbase.form.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button type='submit' loading={isSubmitting} form={formId}>
              {t('memberbase.form.save', { defaultValue: 'Save changes' })}
            </Button>
          </>
        }
      >
        <Stack as='form' id={formId} gap='4' onSubmit={methods.handleSubmit(onSubmit)}>
          {columns.map((col) => {
            const isPhone = col.id === 'phone'
            const isPassword = col.id === 'password'
            const isBirthdate = col.id === 'birthDate'
            const isWeighted = col.id === 'weight'

            return (
              <FormControl key={col.id} invalid={!!methods.formState.errors[col.id]}>
                <FormLabel>{col.label}</FormLabel>
                {isWeighted ? (
                  <Controller
                    name={col.id}
                    control={methods.control}
                    rules={fieldValidations[col.id]}
                    render={({ field }) => (
                      <NumberInput.Root
                        w='full'
                        value={field.value === '' ? '' : String(field.value ?? '')}
                        onValueChange={(details) => field.onChange(details.value)}
                      >
                        <NumberInput.Input />
                        <NumberInput.Control>
                          <NumberInput.IncrementTrigger />
                          <NumberInput.DecrementTrigger />
                        </NumberInput.Control>
                      </NumberInput.Root>
                    )}
                  />
                ) : (
                  <Input
                    {...methods.register(col.id, {
                      ...(fieldValidations[col.id] || {}),
                      ...(isPhone && {
                        onChange: () => {
                          setPhoneEdited(true)
                        },
                      }),
                      ...(isPassword && {
                        onChange: () => {
                          setPasswordEdited(true)
                        },
                      }),
                    })}
                    placeholder={
                      (hadPhone && isPhone) || ((hadPassword || hasKeptPassword) && isPassword) ? '•••••••••••' : ''
                    }
                    type={isBirthdate ? 'date' : isPhone ? 'tel' : isPassword ? 'password' : 'text'}
                    autoComplete={isPassword ? 'new-password' : undefined}
                    required={false} // we don't want HTML5 validation
                  />
                )}
                {isPhone && phoneWillBeRemoved ? (
                  <FormHelperText color='fg.error'>
                    {t('memberbase.form.phone_will_be_removed', {
                      defaultValue: 'The stored phone number will be removed when you save.',
                    })}
                  </FormHelperText>
                ) : isPhone && hadPhone ? (
                  <FormHelperText>
                    {t('memberbase.form.phone_warning', {
                      defaultValue: 'Phone number hidden. Any changes here will overwrite it.',
                    })}
                  </FormHelperText>
                ) : isPassword && passwordWillBeRemoved ? (
                  <FormHelperText color='fg.error'>
                    {t('memberbase.form.password_will_be_removed', {
                      defaultValue: 'The stored password will be removed when you save.',
                    })}
                  </FormHelperText>
                ) : isPassword && (hadPassword || hasKeptPassword) ? (
                  <FormHelperText>
                    {t('memberbase.form.password_set', {
                      defaultValue: 'A password is set. Type a new one to replace it.',
                    })}
                  </FormHelperText>
                ) : null}
                <FormErrorMessage mt='2'>
                  {methods.formState.errors[col.id]?.message?.toString() || 'Error performing the operation'}
                </FormErrorMessage>
              </FormControl>
            )
          })}
        </Stack>
      </PanelDrawer>
    </FormProvider>
  )
}
