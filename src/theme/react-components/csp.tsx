import {
  AlertDescription,
  AlertIndicator,
  AlertRoot as Alert,
  Button,
  CheckboxControl,
  CheckboxHiddenInput,
  CheckboxLabel,
  CheckboxRoot,
  chakra,
  Dialog,
  FieldErrorText as FormErrorMessage,
  FieldHelperText as FormHelperText,
  FieldLabel as FormLabel,
  FieldRoot as FormControl,
  Flex,
  Input,
  Portal,
  PinInputControl,
  PinInputHiddenInput,
  PinInputInput,
  PinInputLabel,
  PinInputRoot,
  Stack,
  Text,
  VisuallyHidden,
  VStack,
  type BoxProps,
  type ButtonProps,
  type DialogContentProps,
} from '@chakra-ui/react'
import { defineComponent, type ComponentsPartialDefinition, type CspAuthField } from '@vocdoni/react-components'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { stashCrispIdentity } from '~components/Process/CrispNickname'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'

// The Crisp nickname: the first typed field that is not the password or the contact, as "<field> <value>", else
// the contact as "email" or "phone" the way the flow routes it. Read from the DOM so the password, which the flow
// hashes, is never kept in state.
const crispIdentity = (form: HTMLFormElement, fields: CspAuthField[]) => {
  const values = new FormData(form)
  for (const field of fields) {
    if (field.name === 'password' || field.name === 'contact') continue
    const value = String(values.get(field.name) ?? '').trim()
    if (value) return `${field.name} ${value}`
  }

  const contact = fields.find((field) => field.name === 'contact')
  const contactValue = String(values.get('contact') ?? '').trim()
  if (!contact || !contactValue) return undefined
  const isEmail = contact.type === 'email' || (contact.type === 'text' && contactValue.includes('@'))
  return `${isEmail ? 'email' : 'phone'} ${contactValue}`
}

// A literal style prop next to a spread of all the style props overflows TypeScript (TS2590), so it is typed once and
// spread. The slots' own props are declared as the component's (`rest`) for the same reason: one type for both spreads.
const triggerStyle: ButtonProps = { w: 'full' }
const contentStyle: DialogContentProps = { w: 'full', maxW: 'lg' }

// The voter's CSP identify flow: the packaged CspAuth decides what each slot shows, these only draw it.
export const cspAuthComponents: ComponentsPartialDefinition = {
  CspAuthTrigger: defineComponent<'CspAuthTrigger', ButtonProps>(({ label, onClick, loading, ...props }) => {
    const rest: ButtonProps = props
    return (
      <Button type='button' {...triggerStyle} onClick={onClick} aria-busy={loading || undefined} {...rest}>
        {label}
      </Button>
    )
  }),
  CspAuthLogout: defineComponent<'CspAuthLogout', ButtonProps>(({ label, onClick, ...props }) => (
    <Button type='button' onClick={onClick} {...props}>
      {label}
    </Button>
  )),
  CspAuthModal: defineComponent<'CspAuthModal', BoxProps>(
    ({ isOpen, onClose, title, closeLabel, content, ...props }) => {
      const rest: DialogContentProps = props
      return (
        <Dialog.Root size='sm' open={isOpen} onOpenChange={({ open }) => !open && onClose()}>
          <Portal>
            <Dialog.Backdrop />
            <Dialog.Positioner p={{ base: '4', md: '6' }}>
              <Dialog.Content {...contentStyle} {...rest}>
                <Dialog.CloseTrigger asChild>
                  <CloseButton aria-label={closeLabel} />
                </Dialog.CloseTrigger>
                <DialogHeader title={title} />
                <Dialog.Body>{content}</Dialog.Body>
              </Dialog.Content>
            </Dialog.Positioner>
          </Portal>
        </Dialog.Root>
      )
    }
  ),
  CspAuthIdentifyForm: defineComponent<'CspAuthIdentifyForm', BoxProps>(
    ({ fields, terms, termsField, error, loading, submitLabel, info, onSubmit, ...props }) => {
      const { t } = useTranslation()

      return (
        <chakra.form
          {...props}
          noValidate
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            stashCrispIdentity(crispIdentity(event.currentTarget, fields))
            onSubmit(event)
          }}
          w='full'
        >
          <Stack gap='4'>
            {fields.map((field) => (
              <FormControl key={field.name} invalid={!!field.error} required={field.required}>
                <FormLabel>{field.label}</FormLabel>
                <Input {...field.inputProps} type={field.type} />
                {field.helper ? (
                  <FormHelperText>
                    {/* The contact must match the census record, so the warning leads the hint. */}
                    {field.name === 'contact' ? (
                      <>
                        <Text as='span' fontWeight='bold'>
                          {t('csp.important')}:
                        </Text>{' '}
                      </>
                    ) : null}
                    {field.helper}
                  </FormHelperText>
                ) : null}
                {field.error ? <FormErrorMessage>{field.error}</FormErrorMessage> : null}
              </FormControl>
            ))}

            {error ? (
              <Alert status='error' role='alert'>
                <AlertIndicator />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {termsField ? (
              <FormControl invalid={!!termsField.error} required>
                <CheckboxRoot>
                  <CheckboxHiddenInput {...termsField.inputProps} />
                  <CheckboxControl />
                  <CheckboxLabel>{terms}</CheckboxLabel>
                </CheckboxRoot>
                {termsField.error ? <FormErrorMessage>{termsField.error}</FormErrorMessage> : null}
              </FormControl>
            ) : null}
            {!termsField && terms ? <Text textStyle='body-sm'>{terms}</Text> : null}

            <Button type='submit' w='full' mt='2' loading={loading}>
              {submitLabel}
            </Button>
            {info ? (
              <Text textAlign='center' textStyle='body-sm'>
                {info}
              </Text>
            ) : null}
          </Stack>
        </chakra.form>
      )
    }
  ),
  CspAuthCodeForm: defineComponent<'CspAuthCodeForm', BoxProps>(
    ({
      title,
      helper,
      code,
      length,
      onCodeChange,
      error,
      notice,
      loading,
      submitLabel,
      onSubmit,
      resendLabel,
      onResend,
      resending,
      resendDisabled,
      startOverLabel,
      onStartOver,
      actionsDisabled,
      footer,
      ...props
    }) => {
      const countdownId = useId()
      const { status, countdown } = splitResendCountdown(notice, resendDisabled)
      // A countdown with no notice of its own (a resend refused for its wait) is announced once, at its first value.
      const [announced, setAnnounced] = useState<string>()
      useEffect(() => {
        setAnnounced((previous) => (countdown && !status ? (previous ?? countdown) : undefined))
      }, [countdown, status])
      // Zag reports the boxes joined, so feeding that back would shift the digits after a cleared box left. The boxes
      // are kept by position here, and the joined digits still go upstream.
      const [digits, setDigits] = useState(() => Array.from({ length }, (_, index) => code[index] ?? ''))
      useEffect(() => {
        // Clears the boxes when the host empties `code`. The packaged step never clears it itself, so this
        // only follows a host that does.
        if (code === '') setDigits(Array.from({ length }, () => ''))
      }, [code, length])

      return (
        <chakra.form {...props} noValidate onSubmit={onSubmit} w='full'>
          <VStack gap='5' align='stretch'>
            <FormControl>
              <PinInputRoot
                size='lg'
                count={length}
                otp
                value={digits}
                onValueChange={({ value, valueAsString }) => {
                  setDigits(Array.from({ length }, (_, index) => value[index] ?? ''))
                  onCodeChange(valueAsString)
                }}
                autoFocus
              >
                <PinInputLabel fontWeight='medium'>{title}</PinInputLabel>
                <PinInputHiddenInput />
                <PinInputControl w='full' gap='3'>
                  {Array.from({ length }, (_, index) => (
                    <PinInputInput key={index} index={index} />
                  ))}
                </PinInputControl>
              </PinInputRoot>
              <FormHelperText mt='3'>{helper}</FormHelperText>
            </FormControl>

            {status ? (
              <Text role='status' textStyle='body-sm' color='fg.muted'>
                {status}
              </Text>
            ) : announced ? (
              <VisuallyHidden role='status'>{announced}</VisuallyHidden>
            ) : null}
            {countdown ? (
              <Text id={countdownId} textStyle='body-sm' color='fg.muted'>
                {countdown}
              </Text>
            ) : null}
            {error ? (
              <Alert status='error' role='alert'>
                <AlertIndicator />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <Button type='submit' w='full' loading={loading}>
              {submitLabel}
            </Button>
            <Flex justify='space-between' wrap='wrap' gap='2'>
              <Button
                type='button'
                variant='link'
                onClick={onResend}
                disabled={actionsDisabled || resending || resendDisabled}
                aria-describedby={countdown ? countdownId : undefined}
                loading={resending}
              >
                {resendLabel}
              </Button>
              <Button type='button' variant='link' onClick={onStartOver} disabled={actionsDisabled}>
                {startOverLabel}
              </Button>
            </Flex>
            {footer ? (
              <Text textStyle='body-sm' color='fg.muted'>
                {footer}
              </Text>
            ) : null}
          </VStack>
        </chakra.form>
      )
    }
  ),
}

// The packaged step appends the ticking resend countdown to `notice` as its last ". "-joined part while
// `resendDisabled`. It is kept out of the live region, which would announce it every second.
const splitResendCountdown = (notice: string | undefined, resendDisabled?: boolean) => {
  if (!notice || !resendDisabled) return { status: notice, countdown: undefined }
  const cut = notice.lastIndexOf('. ')
  return cut < 0
    ? { status: undefined, countdown: notice }
    : { status: notice.slice(0, cut), countdown: notice.slice(cut + 2) }
}
