import { Button, Stack, useDisclosure } from '@chakra-ui/react'
import { cloneElement, useRef } from 'react'
import { FormProvider } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { PanelDrawer } from '~components/ui/Drawer'
import { MemberFields } from './MemberFields'
import { useMemberForm } from './useMemberForm'

type MemberManagerProps = {
  control?: React.ReactElement<Record<string, unknown>>
  open?: boolean
  onOpenChange?: (open: boolean) => void
  // Only the members list's add form reopens a member refused for lack of voter places
  restoreDraft?: boolean
}

type TriggerEvent = {
  defaultPrevented?: boolean
}

// Adds a member. An existing member is edited in place in its row (MemberRowDetail.tsx).
export const MemberManager = ({
  control,
  open: controlledOpen,
  onOpenChange,
  restoreDraft = false,
}: MemberManagerProps) => {
  const { t } = useTranslation()
  const { open: disclosureOpen, onOpen, onClose } = useDisclosure()
  const btnRef = useRef(null)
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

  const form = useMemberForm({
    restoreDraft,
    onDone: () => closeDrawer(),
    onDraftRestored: () => openDrawer(),
  })
  const { methods, formId, onSubmit, reset, isSubmitting } = form

  const handleClose = () => {
    reset()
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
        title={t('memberbase.add_member.title', { defaultValue: 'Add Member' })}
        description={t('memberbase.add_member.description', { defaultValue: 'Fill in the member details below.' })}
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
          <MemberFields form={form} />
        </Stack>
      </PanelDrawer>
    </FormProvider>
  )
}
