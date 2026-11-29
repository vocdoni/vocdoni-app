import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  Dialog,
  FieldLabel as FormLabel,
  FieldRoot as FormControl,
  Flex,
  HStack,
  RadioGroup,
  Stack,
  Text,
} from '@chakra-ui/react'
import { ComponentProps, ReactNode } from 'react'
import { Controller, FormProvider, useForm, useFormContext } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { roleIcons } from '~components/Layout/SaasSelector'
import { teamWriterLimitErrorMessage } from '~components/Pricing/payment-errors'
import { useToast } from '~components/Toast'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import { ListLoader } from '~components/ui/Loader'
import { Role, useRoles } from '~src/queries/organization'
import { useUpdateRole } from './queries'
import type { ActiveUser, ActiveUserModalProps, UpdateRoleBody } from './types'

type ChangeRoleFormProps = {
  user: ActiveUser
  onClose: () => void
}

type RoleRadioProps = ComponentProps<typeof RadioGroup.Item> & {
  fieldName: ReactNode
  description: ReactNode
  value: string
}

const RoleRadio = ({ fieldName: title, description, value, disabled, ...props }: RoleRadioProps) => {
  return (
    <RadioGroup.Item
      value={value}
      disabled={disabled}
      border='sm'
      borderRadius='md'
      p='2'
      cursor='button'
      _checked={{ borderColor: 'border.emphasized' }}
      _hover={{ borderColor: 'border.emphasized' }}
      _disabled={{ opacity: 'inactive', cursor: 'disabled' }}
      {...props}
    >
      <RadioGroup.ItemHiddenInput />
      <Flex align='start' gap='4'>
        <RadioGroup.ItemIndicator mt='1' />
        <Box flex='1'>
          <Flex gap='2' align='center' mb='1'>
            <Text>{roleIcons[value]}</Text>
            <RadioGroup.ItemText as='span' fontWeight='semibold'>
              {title}
            </RadioGroup.ItemText>
          </Flex>
          <Text textStyle='body-sm' color='fg.muted'>
            {description}
          </Text>
        </Box>
      </Flex>
    </RadioGroup.Item>
  )
}

const getRoleDescription = (role: Role) => {
  const hasOrgPermission = role.organizationWritePermission
  const hasProcessPermission = role.processWritePermission

  if (hasOrgPermission && hasProcessPermission) {
    return (
      <Trans i18nKey='role.full_access.description' defaults='Full access to all organization settings and members.' />
    )
  } else if (hasOrgPermission || hasProcessPermission) {
    return (
      <Trans
        i18nKey='role.manage_members_votes.description'
        defaults='Can manage members, groups, censuses, and voting processes.'
      />
    )
  }

  return <Trans i18nKey='role.read_only.description' defaults='Read-only access to organization data.' />
}

const RoleRadioGroup = () => {
  const { t } = useTranslation()
  const { data: roles, isLoading: rolesLoading, isError: rolesError, error: rolesFetchError } = useRoles()
  const { control } = useFormContext()

  if (rolesError) return <Alert.Root status='error'>{rolesFetchError?.message || t('error.loading_roles')}</Alert.Root>

  return (
    <FormControl>
      <FormLabel fontSize='sm'>{t('role.update.new_role', { defaultValue: 'New role' })}</FormLabel>
      {rolesLoading && <ListLoader />}
      <Controller
        name='role'
        control={control}
        render={({ field }) => (
          <RadioGroup.Root value={field.value} onValueChange={({ value }) => field.onChange(value)} colorPalette='gray'>
            <Stack direction='column' gap='2'>
              {roles?.map((role: Role) => (
                <RoleRadio
                  key={role.role}
                  value={role.role}
                  fieldName={role.name}
                  description={getRoleDescription(role)}
                />
              ))}
            </Stack>
          </RadioGroup.Root>
        )}
      />
    </FormControl>
  )
}

const ChangeRoleForm = ({ user, onClose }: ChangeRoleFormProps) => {
  const toast = useToast()
  const { t } = useTranslation()
  const methods = useForm<UpdateRoleBody>({
    defaultValues: {
      role: user.role,
    },
  })
  const updateRole = useUpdateRole()

  const onSubmit = (body: UpdateRoleBody) => {
    updateRole.mutate(
      { id: user?.info.id.toString(), body },
      {
        onSuccess: (): void => {
          toast({
            title: t('role.update.success', { defaultValue: 'Role updated successfully' }),
            type: 'success',
            duration: 5000,
            isClosable: true,
          })
          onClose()
        },
        onError: (error: Error): void => {
          toast({
            title: t('role.update.error', { defaultValue: 'Error updating role' }),
            description: teamWriterLimitErrorMessage(t, error) ?? error.message,
            type: 'error',
            duration: 5000,
            isClosable: true,
          })
        },
      }
    )
  }

  const currentRole = user?.role
  const fullName = `${user?.info?.firstName} ${user?.info?.lastName}`

  return (
    <FormProvider {...methods}>
      <Flex as='form' direction='column' gap='4' onSubmit={methods.handleSubmit(onSubmit)}>
        <Card.Root variant='section' size='sm' flexDirection='row' alignItems='center'>
          <Avatar.Root>
            <Avatar.Fallback name={fullName} />
          </Avatar.Root>
          <Box ml='3'>
            <HStack align='center'>
              <Text fontWeight='bold'>{fullName}</Text>
            </HStack>
            <Flex direction='column'>
              <Text textStyle='body-sm' color='fg.muted'>
                {user?.info.email}
              </Text>
            </Flex>
          </Box>
        </Card.Root>
        <Text textStyle='body-sm' fontWeight='bold'>
          {t('role.update.current_role', {
            defaultValue: 'Current Role',
          })}
        </Text>
        <Card.Root variant='section' size='sm'>
          <Flex gap='2' align='center'>
            <Text>{roleIcons[currentRole]}</Text>
            <Text textStyle='role-name'>{currentRole}</Text>
          </Flex>
        </Card.Root>
        <RoleRadioGroup />
        <Flex gap='2' justifyContent='flex-end' mt='4'>
          <Button variant='outline' onClick={onClose}>
            {t('role.update.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button loading={updateRole.isPending} type='submit'>
            {t('role.update.save', {
              defaultValue: 'Update role',
            })}
          </Button>
        </Flex>
      </Flex>
    </FormProvider>
  )
}

export const ChangeRoleModal = ({ open, onOpenChange, user }: ActiveUserModalProps) => {
  const { t } = useTranslation()
  const onClose = () => onOpenChange({ open: false })

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} closeOnInteractOutside={false}>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW='xl' py='4'>
          <Dialog.CloseTrigger asChild>
            <CloseButton />
          </Dialog.CloseTrigger>
          <DialogHeader
            title={t('role.update.title', { defaultValue: 'Change team member role' })}
            description={
              <Trans i18nKey='role.update.subtitle'>
                Update the permissions for this team member by changing their role.
              </Trans>
            }
          />
          <Dialog.Body>
            <ChangeRoleForm user={user} onClose={onClose} />
          </Dialog.Body>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  )
}
