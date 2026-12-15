import { Box, Button, type ButtonProps, Icon, Stack, Tag, Text, useDisclosure, Wrap, WrapItem } from '@chakra-ui/react'
import { useId } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { UsersIcon } from '~theme/icons'
import { useNavigate } from 'react-router'
import InputBasic from '~components/Form/InputBasic'
import { PanelDrawer } from '~components/ui/Drawer'
import { useToast } from '~components/Toast'
import { Routes } from '~routes'
import { useCreateGroup } from '~src/queries/groups'
import { Member } from '~src/queries/members'
import { useTable } from '../TableProvider'
import { memberAlias } from './memberAlias'

type CreateGroupButtonProps = {
  members?: Member[]
  total?: number
} & ButtonProps

export const CreateGroupButton = ({ children, members, total, ...rest }: CreateGroupButtonProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { open: isOpen, onOpen, onClose } = useDisclosure({ defaultOpen: false })
  const { selectedRows } = useTable()
  const navigate = useNavigate()
  const createGroupMutation = useCreateGroup()
  const formId = useId()
  const methods = useForm({
    defaultValues: {
      title: '',
      description: '',
    },
  })

  const selectedMembers = members ?? selectedRows
  const visible = selectedMembers.slice(0, 5)
  const selectedCount = total ?? selectedMembers.length
  const remainingCount = selectedCount - visible.length

  const createGroup = (data) => {
    const memberIDs = selectedRows.map((row) => row.id)
    const group = {
      ...data,
      ...(memberIDs.length > 0 && { memberIDs }),
    }
    createGroupMutation.mutate(group, {
      onSuccess: () => {
        toast({
          title: t('members.table.create_group_success', {
            defaultValue: 'Group created successfully',
          }),
          type: 'success',
          duration: 3000,
          isClosable: true,
        })
        onClose()
        navigate(Routes.dashboard.memberbase.censuses)
      },
      onError: (error: Error) => {
        toast({
          title: t('members.table.create_group_error', {
            defaultValue: 'Error creating group',
          }),
          description: error.message,
          type: 'error',
          duration: 3000,
          isClosable: true,
        })
      },
    })
  }

  return (
    <>
      <Button size='sm' variant='outline' onClick={onOpen} {...rest}>
        <Icon as={UsersIcon} />
        {children}
      </Button>
      <PanelDrawer
        open={isOpen}
        placement='end'
        onOpenChange={({ open }) => (!open ? onClose() : undefined)}
        size='sm'
        title={t('members.table.create_group_form_title', { defaultValue: 'Create New Group' })}
        description={t('members.table.create_group_form_description', {
          defaultValue:
            'Create a new group from selected members. This will organize them for future voting processes.',
        })}
        footer={
          <>
            <Button variant='outline' onClick={onClose}>
              {t('members.table.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button disabled={!selectedCount} type='submit' form={formId}>
              {t('members.table.create_group', { defaultValue: 'Create group' })}
            </Button>
          </>
        }
      >
        <FormProvider {...methods}>
          <Box as='form' id={formId} onSubmit={methods.handleSubmit(createGroup)}>
            <Stack gap='4'>
              <InputBasic
                formValue='title'
                label={t('members.table.group_name', { defaultValue: 'Group name' })}
                required
              />
              <InputBasic
                formValue='description'
                label={t('members.table.group_description', { defaultValue: 'Description (Optional)' })}
                placeholder={t('members.table.group_description_placeholder', {
                  defaultValue: 'Enter a brief description of the group',
                })}
              />
              <Box>
                <Text mb='1'>{t('members.table.group_members', { defaultValue: 'Selected Members' })}</Text>
                <Box p='4'>
                  <Text textStyle='body-sm' mb='2'>
                    {t('members.table.group_members_count', {
                      defaultValue: '{{count}} members selected',
                      count: selectedCount,
                    })}
                  </Text>
                  <Wrap>
                    {visible.map((member) => (
                      <WrapItem key={member.id}>
                        <Tag.Root size='sm' variant='subtle' colorPalette='gray'>
                          <Tag.Label>{memberAlias(member)}</Tag.Label>
                        </Tag.Root>
                      </WrapItem>
                    ))}
                    {remainingCount > 0 && (
                      <WrapItem>
                        <Tag.Root size='sm' variant='outline' colorPalette='brand'>
                          <Tag.Label>
                            {t('members.table.remaining_members', {
                              defaultValue: '+{{count}} more',
                              count: remainingCount,
                            })}
                          </Tag.Label>
                        </Tag.Root>
                      </WrapItem>
                    )}
                  </Wrap>
                </Box>
              </Box>
            </Stack>
          </Box>
        </FormProvider>
      </PanelDrawer>
    </>
  )
}
