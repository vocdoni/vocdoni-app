import {
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  FieldLabel as FormLabel,
  IconButton,
  Input,
  useDisclosure,
  VStack,
} from '@chakra-ui/react'
import { useMutation } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { EditIcon } from '~theme/icons'
import { ApiEndpoints } from '~components/Auth/api'
import type { LoginResponse } from '~components/Auth/authQueries'
import { isStepUpCancelled, useStepUp } from '~components/Auth/StepUp'
import { useAuth } from '~components/Auth/useAuth'
import { ModalForm, useModalForm } from '~components/Form/ModalForm'
import { useToast } from '~components/Toast'

interface PasswordFormData {
  oldPassword: string
  newPassword: string
  confirmPassword: string
}

interface UpdatePasswordParams {
  oldPassword: string
  newPassword: string
}

const useUpdatePassword = () => {
  const { bearedFetch, setSession } = useAuth()
  const withStepUp = useStepUp()

  return useMutation<LoginResponse | undefined, Error, UpdatePasswordParams>({
    mutationFn: (params) =>
      withStepUp(() =>
        bearedFetch<LoginResponse | undefined>(ApiEndpoints.Password, {
          method: 'PUT',
          body: params,
        })
      ),
    // A password change revokes every session, this one included, and answers with a fresh token.
    // Older backends answer with no body and keep the current session valid.
    onSuccess: (data) => {
      if (data?.token) setSession(data)
    },
  })
}

interface PasswordFormProps {
  onSuccess?: () => void
}

const PasswordForm = ({ onSuccess }: PasswordFormProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const updatePassword = useUpdatePassword()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormData>()

  const { formRef, setIsSubmitting, onClose } = useModalForm()

  useEffect(() => {
    setIsSubmitting(isSubmitting)
  }, [isSubmitting, setIsSubmitting])

  const onSubmit = async (data: PasswordFormData) => {
    try {
      await updatePassword.mutateAsync({
        oldPassword: data.oldPassword,
        newPassword: data.newPassword,
      })

      toast({
        title: t('password_update.success', { defaultValue: 'Password updated successfully' }),
        type: 'success',
      })
      reset()
      onSuccess?.()
      onClose()
    } catch (error) {
      if (isStepUpCancelled(error)) return
      toast({
        title: t('password_update.error', { defaultValue: 'Failed to update password' }),
        type: 'error',
      })
    }
  }

  return (
    <form
      method='post'
      onSubmit={(e) => {
        e.stopPropagation()
        handleSubmit(onSubmit)(e)
      }}
      ref={formRef}
    >
      <VStack gap='6' align='stretch'>
        <FormControl invalid={!!errors.oldPassword}>
          <FormLabel>{t('password_update.old.label', { defaultValue: 'Current Password' })}</FormLabel>
          <Input
            type='password'
            autoComplete='current-password'
            {...register('oldPassword', {
              required: t('password_update.old.required', { defaultValue: 'Current password is required' }),
            })}
          />
          <FormErrorMessage>{errors.oldPassword?.message}</FormErrorMessage>
        </FormControl>

        <FormControl invalid={!!errors.newPassword}>
          <FormLabel>{t('password_update.new.label', { defaultValue: 'New Password' })}</FormLabel>
          <Input
            type='password'
            autoComplete='new-password'
            {...register('newPassword', {
              required: t('password_update.new.required', { defaultValue: 'Password is required' }),
              minLength: {
                value: 8,
                message: t('password_update.new.minLength', { defaultValue: 'Password must be at least 8 characters' }),
              },
            })}
          />
          <FormErrorMessage>{errors.newPassword?.message}</FormErrorMessage>
        </FormControl>
      </VStack>
    </form>
  )
}

interface ChangePasswordModalProps {
  isOpen: boolean
  onClose: () => void
}

const ChangePasswordModal = ({ isOpen, onClose }: ChangePasswordModalProps) => {
  const { t } = useTranslation()

  return (
    <ModalForm
      isOpen={isOpen}
      onClose={onClose}
      title={t('change_password.title', { defaultValue: 'Change password' })}
      subtitle={t('change_password.subtitle', {
        defaultValue: 'Enter your current password and a new password to update your credentials.',
      })}
      submitText={t('password_update.actions.save', { defaultValue: 'Save Password' })}
    >
      <PasswordForm />
    </ModalForm>
  )
}

export const ChangePasswordButton = () => {
  const { t } = useTranslation()
  const { open: isOpen, onOpen, onClose } = useDisclosure()

  return (
    <>
      <IconButton
        onClick={onOpen}
        aria-label={t('change_password.title', { defaultValue: 'Change password' })}
        variant={'outline'}
      >
        <EditIcon />
      </IconButton>
      <ChangePasswordModal isOpen={isOpen} onClose={onClose} />
    </>
  )
}
