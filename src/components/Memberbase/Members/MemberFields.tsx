import {
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  FieldHelperText as FormHelperText,
  FieldLabel as FormLabel,
  Input,
  NumberInput,
} from '@chakra-ui/react'
import { Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { maskIfNeeded } from './maskIfNeeded'
import type { MemberForm } from './useMemberForm'

type MemberFieldsProps = {
  form: MemberForm
}

// One field per table column, shared by the add drawer and the row or card an existing member is edited in.
export const MemberFields = ({ form }: MemberFieldsProps) => {
  const { t } = useTranslation()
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

  return (
    <>
      {columns.map((col) => {
        const isPhone = col.id === 'phone'
        const isPassword = col.id === 'password'
        const isNationalId = col.id === 'nationalId'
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
            ) : null}
            <FormErrorMessage mt='2'>
              {methods.formState.errors[col.id]?.message?.toString() || 'Error performing the operation'}
            </FormErrorMessage>
          </FormControl>
        )
      })}
    </>
  )
}
