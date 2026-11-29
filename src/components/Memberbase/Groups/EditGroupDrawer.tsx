import {
  Box,
  Button,
  FieldErrorText as FormErrorMessage,
  FieldLabel as FormLabel,
  FieldRoot as FormControl,
  Stack,
  Textarea,
} from '@chakra-ui/react'
import { useEffect, useId } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import InputBasic from '~components/Form/InputBasic'
import { useToast } from '~components/Toast'
import { PanelDrawer } from '~components/ui/Drawer'
import { Group, useUpdateGroup } from '~src/queries/groups'

type EditGroupDrawerProps = {
  group: Group
  isOpen: boolean
  onClose: () => void
}

type EditGroupFormData = {
  title: string
  description: string
}

export const EditGroupDrawer = ({ group, isOpen, onClose }: EditGroupDrawerProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const updateGroup = useUpdateGroup()
  const formId = useId()
  const methods = useForm<EditGroupFormData>({
    defaultValues: {
      title: group.title,
      description: group.description,
    },
  })

  const { handleSubmit, register, reset, formState } = methods

  useEffect(() => {
    if (!isOpen) return

    reset({
      title: group.title,
      description: group.description,
    })
  }, [group.description, group.title, isOpen, reset])

  const onSubmit = handleSubmit((values) => {
    updateGroup.mutate(
      {
        groupId: group.id,
        body: {
          title: values.title.trim(),
          description: values.description.trim(),
        },
      },
      {
        onSuccess: () => {
          toast({
            title: t('group.actions.edit_success', { defaultValue: 'Group updated successfully' }),
            type: 'success',
            duration: 3000,
            closable: true,
          })
          onClose()
        },
        onError: (error) => {
          toast({
            title: t('group.actions.edit_error', { defaultValue: 'Error updating group' }),
            description: error.message,
            type: 'error',
            duration: 3000,
            closable: true,
          })
        },
      }
    )
  })

  return (
    <PanelDrawer
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      size='sm'
      title={t('actions.edit', { defaultValue: 'Edit' })}
      description={t('group.actions.edit_description', {
        defaultValue: 'Update the name and description of this group.',
      })}
      footer={
        <>
          <Button variant='outline' onClick={onClose}>
            {t('actions.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button type='submit' loading={updateGroup.isPending} form={formId}>
            {t('actions.save', { defaultValue: 'Save changes' })}
          </Button>
        </>
      }
    >
      <FormProvider {...methods}>
        <Box as='form' id={formId} onSubmit={onSubmit}>
          <Stack gap='4'>
            <InputBasic
              formValue='title'
              label={t('members.table.group_name', { defaultValue: 'Group name' })}
              required
              validation={{
                setValueAs: (value) => (typeof value === 'string' ? value.trim() : value),
              }}
            />
            <FormControl invalid={!!formState.errors.description}>
              <FormLabel>{t('members.table.group_description', { defaultValue: 'Description (Optional)' })}</FormLabel>
              <Textarea
                {...register('description')}
                placeholder={t('members.table.group_description_placeholder', {
                  defaultValue: 'Enter a brief description of the group',
                })}
              />
              <FormErrorMessage>{formState.errors.description?.message?.toString()}</FormErrorMessage>
            </FormControl>
          </Stack>
        </Box>
      </FormProvider>
    </PanelDrawer>
  )
}
