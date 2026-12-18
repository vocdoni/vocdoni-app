import {
  Button,
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  FieldHelperText as FormHelperText,
  FieldLabel as FormLabel,
  Icon,
  Input,
  NumberInput,
  Text,
} from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { Controller } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { WarningIcon } from '~theme/icons'
import { maskIfNeeded } from './maskIfNeeded'
import type { NewMemberChecks } from './useNewMemberChecks'
import type { MemberForm } from './useMemberForm'

type MemberFieldsProps = {
  form: MemberForm
  // The weight and the password sit behind a "More details" toggle, as they are rarely needed
  foldExtra?: boolean
  // Set on the new member's form only: the number, email and ID checks against the members already there
  checks?: NewMemberChecks
}

const EXTRA_COLUMNS = ['weight', 'password']

// One field per table column, shared by the new member row and the row or card an existing member is edited in.
export const MemberFields = ({ form, foldExtra = false, checks }: MemberFieldsProps) => {
  const { t } = useTranslation()
  const [showExtra, setShowExtra] = useState(false)
  const {
    member,
    columns,
    methods,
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
  } = form
  const { errors } = methods.formState
  // A refused weight or password stays open, and its toggle goes, until it is fixed
  const extraErrors = EXTRA_COLUMNS.some((id) => !!errors[id])
  const extraOpen = showExtra || extraErrors
  const isFolded = (id: string) => foldExtra && EXTRA_COLUMNS.includes(id)
  const hasFolded = columns.some((col) => isFolded(col.id))

  // Folded fields stay mounted, hidden, so validation still runs on them; a refused one opens the section and takes focus
  useEffect(() => {
    const first = columns.find((col) => errors[col.id])?.id
    if (extraOpen && first && EXTRA_COLUMNS.includes(first)) methods.setFocus(first)
  }, [extraOpen])
  // Once refused, the section stays open: a fix must not fold the field away from under the focus
  useEffect(() => {
    if (extraErrors) setShowExtra(true)
  }, [extraErrors])

  const renderField = (col: (typeof columns)[number]) => {
    const isName = col.id === 'name'
    const isPhone = col.id === 'phone'
    const isPassword = col.id === 'password'
    const isNationalId = col.id === 'nationalId'
    const isBirthdate = col.id === 'birthDate'
    const isWeighted = col.id === 'weight'
    const isMemberNumber = col.id === 'memberNumber'
    const isEmail = col.id === 'email'
    const isChecked = isMemberNumber || isEmail || isNationalId
    // The number is someone else's: an error, as a refused value; an email or ID only warns
    const takenMessage = isMemberNumber ? checks?.numberTakenMessage : undefined
    const duplicateHint = isEmail ? checks?.emailHint : isNationalId ? checks?.nationalIdHint : undefined
    const nextNumber = isMemberNumber ? checks?.nextNumber : undefined
    const hint = isPhone
      ? t('memberbase.form.phone_hint', { defaultValue: 'With the country code.' })
      : isWeighted
        ? t('memberbase.form.weight_hint', { defaultValue: 'Only for votes with weighted voting.' })
        : isPassword
          ? t('memberbase.form.password_hint', {
              defaultValue: 'Only for votes that ask for a password. 6 characters or more, with a letter and a number.',
            })
          : null

    return (
      <FormControl key={col.id} invalid={!!errors[col.id] || !!takenMessage} hidden={isFolded(col.id) && !extraOpen}>
        <FormLabel>
          {col.label}
          {isName && !form.isEdit && (
            <Text as='span' textStyle='label-aside' color='fg.subtle'>
              {t('memberbase.form.required', { defaultValue: '(required)' })}
            </Text>
          )}
        </FormLabel>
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
              ...(isMemberNumber && checks && { validate: checks.validateNumber }),
              ...(isChecked && checks && { onBlur: checks.onBlur }),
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
              ...(isNationalId && {
                onChange: () => {
                  setNationalIdEdited(true)
                },
              }),
            })}
            placeholder={
              isNationalId
                ? maskIfNeeded('nationalId', member?.nationalId)
                : (hadPhone && isPhone) || ((hadPassword || hasKeptPassword) && isPassword)
                  ? '•••••••••••'
                  : ''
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
        ) : isNationalId && nationalIdWillBeRemoved ? (
          <FormHelperText color='fg.error'>
            {t('memberbase.form.national_id_will_be_removed', {
              defaultValue: 'The stored ID number will be removed when you save.',
            })}
          </FormHelperText>
        ) : isNationalId && hadNationalId ? (
          <FormHelperText>
            {t('memberbase.form.national_id_hidden', {
              defaultValue: 'ID number hidden. Type a new one to replace it.',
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
        ) : nextNumber && nextNumber !== methods.watch(col.id) ? (
          <FormHelperText>
            <Trans
              i18nKey='members.new.next_number'
              values={{ number: nextNumber }}
              components={{
                figure: <Text as='span' textStyle='figure' color='fg' />,
                use: (
                  <Button
                    variant='text-action'
                    onClick={() => methods.setValue(col.id, nextNumber, { shouldDirty: true, shouldValidate: true })}
                  />
                ),
              }}
              defaults='The next free one is <figure>{{number}}</figure> <use>Use it</use>'
            />
          </FormHelperText>
        ) : (isEmail || isNationalId) && checks ? (
          // Mounted even when empty, so a screen reader announces the hint when it fills
          <FormHelperText color='fg.warning' role='status' className='ph-no-capture'>
            {duplicateHint && <Icon as={WarningIcon} me='1' />}
            {duplicateHint}
          </FormHelperText>
        ) : hint ? (
          <FormHelperText>{hint}</FormHelperText>
        ) : null}
        <FormErrorMessage mt='2' className='ph-no-capture'>
          {takenMessage ||
            errors[col.id]?.message?.toString() ||
            t('memberbase.form.field_error', { defaultValue: 'Check this value' })}
        </FormErrorMessage>
      </FormControl>
    )
  }

  return (
    <>
      {columns.filter((col) => !isFolded(col.id)).map(renderField)}
      {hasFolded && !extraErrors && (
        <Button
          variant='disclosure'
          size='sm'
          gridColumn='1 / -1'
          justifySelf='start'
          aria-expanded={extraOpen}
          onClick={() => setShowExtra(!extraOpen)}
        >
          {extraOpen
            ? t('memberbase.form.less', { defaultValue: 'Hide vote weight and password' })
            : t('memberbase.form.more', { defaultValue: 'More details: vote weight and password' })}
        </Button>
      )}
      {columns.filter((col) => isFolded(col.id)).map(renderField)}
    </>
  )
}
