import {
  AvatarFallback,
  AvatarImage,
  AvatarRoot,
  Box,
  BoxProps,
  Button,
  Card,
  Flex,
  FieldRoot as FormControl,
  FieldRootProps as FormControlProps,
  FieldErrorText as FormErrorMessage,
  FieldLabel as FormLabel,
  Icon,
  IconButton,
  Image,
  Text,
  chakra,
  useSlotRecipe,
} from '@chakra-ui/react'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { DropzoneInputProps, DropzoneRootProps, FileRejection, useDropzone } from 'react-dropzone'
import { SetValueConfig, useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { DeleteIcon, EditIcon, UploadIcon } from '~theme/icons'
import { ApiEndpoints } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useToast } from '~components/Toast'
import { InlineLoader } from '~components/ui/Loader'
import { chakraProps } from '~utils/chakraProps'
import { dropRejectionMessage, useLatestDrop } from './dropzone'

export type UploaderProps = {
  getRootProps: <T extends DropzoneRootProps>(props?: T) => T
  getInputProps: <T extends DropzoneInputProps>(props?: T) => T
  isDragActive: boolean
  loading?: boolean
  formats?: string[]
}

type ImageUploaderProps = {
  name: string
} & Pick<BoxProps, 'w' | 'h' | 'borderTopRadius'>

const imageAccept = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
}

const useUploadFile = () => {
  const { bearedFetch } = useAuth()
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file1', file)
      const response = await bearedFetch<{ urls: string[] }>(ApiEndpoints.Storage, {
        method: 'POST',
        body: formData,
      })
      return response.urls[0]
    },
  })
}

type ImageDropUploadOptions = {
  name: string
  // Titles of the toasts; without them the caller shows the outcome itself
  successTitle?: string
  failureTitle?: string
  // Prepended to the console error when an upload fails
  logPrefix: string
  setValueOptions?: SetValueConfig
}

// Shared drop handling for the image dropzones: explains rejected drops, uploads the accepted image and stores its
// URL in the `name` form field.
// Drop and upload problems are kept as local state, not form errors: these fields are never registered, so the
// form's validation would never clear a `setError` on them and it would block submitting until a valid image is
// uploaded. It also avoids looking up index-based names (`questions.0.options.2.image`) in the nested errors object
const useImageDropUpload = ({
  name,
  successTitle,
  failureTitle,
  logPrefix,
  setValueOptions,
}: ImageDropUploadOptions) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { setValue } = useFormContext()
  const { mutateAsync: uploadFile } = useUploadFile()
  const [error, setError] = useState<string>()

  // A slow upload from an earlier drop can't overwrite the outcome of a newer one, and once unmounted (e.g. the
  // option was removed) a pending upload has no field left to write to. `isPending` only reflects the latest drop, so
  // the spinner doesn't keep spinning for an upload a newer drop superseded
  const { busy: isPending, start, isLatest, finish } = useLatestDrop()
  // Field-array names are index based (e.g. `questions.0.options.2.image`) and shift when an earlier item is
  // removed, so the upload result must go to the field's current name, not the one captured when it was dropped
  const currentName = useRef(name)
  currentName.current = name
  const onUpload = async (files: File[], rejections: FileRejection[] = []) => {
    // Nothing was dropped at all (e.g. an empty folder): keep any visible error and any upload in flight
    if (!files.length && !rejections.length) return
    const rejected = dropRejectionMessage(
      t,
      files,
      rejections,
      t('uploader.error.invalid_image_type', {
        defaultValue: "This file type isn't supported. Upload a .png or .jpg image.",
      })
    )
    const drop = start(!rejected)
    setError(rejected)
    if (rejected) return
    try {
      const url = await uploadFile(files[0])
      if (!isLatest(drop)) return
      setValue(currentName.current, url, setValueOptions)
      if (successTitle) toast({ title: successTitle, type: 'success', duration: 3000, isClosable: true })
    } catch (e) {
      console.error(logPrefix, e)
      if (!isLatest(drop)) return
      const errorMessage =
        e instanceof Error ? e.message : t('uploader.upload_failed', { defaultValue: 'Upload failed' })
      setError(errorMessage)
      if (failureTitle) {
        toast({ title: failureTitle, description: errorMessage, type: 'error', duration: 3000, isClosable: true })
      }
    } finally {
      finish(drop)
    }
  }

  const dropzone = useDropzone({
    onDrop: onUpload,
    multiple: false,
    accept: imageAccept,
  })

  return { ...dropzone, error, isPending }
}

export const AvatarUploader = (props: FormControlProps) => {
  const { t } = useTranslation()
  const { watch, getValues, setValue } = useFormContext()
  const { getRootProps, getInputProps, isDragActive, isPending, error } = useImageDropUpload({
    name: 'avatar',
    successTitle: t('uploader.avatar_upload_success', { defaultValue: 'Avatar uploaded' }),
    failureTitle: t('uploader.avatar_upload_failed', { defaultValue: 'Avatar upload failed' }),
    logPrefix: 'Error uploading avatar:',
  })

  const avatar = watch('avatar')
  const name = getValues('name')

  return (
    <FormControl invalid={!!error} {...props}>
      <FormLabel>{t('avatar.label', { defaultValue: 'Logo/Avatar' })}</FormLabel>
      <Box borderRadius='full' px='6'>
        {avatar ? (
          <Box position='relative' borderRadius='full' w='32' h='32'>
            <AvatarRoot w='full' h='full'>
              <AvatarImage src={avatar} />
              <AvatarFallback name={name?.toString() || ''} />
            </AvatarRoot>
            <Flex
              position='absolute'
              top='0'
              left='0'
              w='full'
              h='full'
              align='center'
              justify='center'
              bg='scrim'
              opacity='[0]'
              _hover={{ opacity: '[1]' }}
              _focusWithin={{ opacity: '[1]' }}
              transition='[opacity {durations.moderate}]'
              borderRadius='full'
            >
              <IconButton
                aria-label={t('remove_avatar', { defaultValue: 'Remove avatar' })}
                onClick={() => setValue('avatar', '')}
                size='sm'
                variant='danger'
              >
                <DeleteIcon />
              </IconButton>
            </Flex>
          </Box>
        ) : (
          <Flex
            flexDirection='column'
            justifyContent='center'
            alignItems='center'
            gap='2'
            {...chakraProps(getRootProps())}
          >
            <Box
              w='32'
              h='32'
              backgroundColor='bg.emphasized'
              cursor='button'
              borderRadius='full'
              border='md'
              borderColor={isDragActive ? 'state.dragover.border' : 'transparent'}
              transition='[all {durations.moderate} ease-in-out]'
              display='flex'
              alignItems='center'
              justifyContent='center'
            >
              <input {...getInputProps({ 'aria-label': t('avatar.label', { defaultValue: 'Logo/Avatar' }) })} />
              {isPending ? <InlineLoader /> : <Icon as={UploadIcon} boxSize='icon.lg' color='fg.muted' />}
            </Box>
            <Button variant='outline'>
              <Icon as={UploadIcon} boxSize='icon.sm' />
              {t('uploader.click_or_drag_and_drop_image', { defaultValue: 'Upload Image' })}
            </Button>
          </Flex>
        )}
      </Box>
      <FormErrorMessage>{error}</FormErrorMessage>
    </FormControl>
  )
}

export const ImageUploader = ({ name, borderTopRadius, w = 'full', h = '[150px]' }: ImageUploaderProps) => {
  const { t } = useTranslation()
  const { control } = useFormContext()
  const { getRootProps, getInputProps, isDragActive, isPending, error } = useImageDropUpload({
    name,
    successTitle: t('uploader.image_upload_success', { defaultValue: 'Image uploaded' }),
    failureTitle: t('uploader.image_upload_failed', { defaultValue: 'Image upload failed' }),
    logPrefix: 'Error uploading image:',
    setValueOptions: { shouldDirty: true },
  })

  const value = useWatch({ control, name })

  return (
    <FormControl invalid={!!error}>
      <Flex direction='column' gap='2' align='center' w='full'>
        {value ? (
          <Flex
            {...chakraProps(getRootProps())}
            w={w}
            h={h}
            position='relative'
            overflow='hidden'
            borderTopRadius={borderTopRadius}
            cursor='button'
          >
            <input {...getInputProps()} />
            <Image
              src={value}
              alt={t('uploaded_image_preview', { defaultValue: 'Preview of the uploaded image' })}
              w='full'
              h='full'
              objectFit='cover'
            />
            {/* A new image dropped over the current one is uploading */}
            {isPending && (
              <Flex position='absolute' inset='0' align='center' justify='center' bg='scrim.strong'>
                <InlineLoader color='scrim.fg' />
              </Flex>
            )}
          </Flex>
        ) : (
          <Flex
            {...chakraProps(getRootProps())}
            w={w}
            h={h}
            bg='surface.inverse'
            justify='center'
            align='center'
            cursor='button'
            borderTopRadius={borderTopRadius}
            borderColor={isDragActive ? 'state.dragover.border' : 'surface.inverse.border'}
          >
            <input {...getInputProps()} />
            {isPending ? (
              <InlineLoader color='surface.inverse.fg' />
            ) : (
              <Icon as={UploadIcon} boxSize='icon.lg' color='surface.inverse.fg.muted' />
            )}
          </Flex>
        )}
      </Flex>
      <FormErrorMessage>{error}</FormErrorMessage>
    </FormControl>
  )
}

type ImageSwapProps = {
  name: string
  /** The button's accessible name: it shows only the image. */
  label: string
  changed?: boolean
  /** Why the last file was refused, for the caller to show: the button has no room for it. */
  onError: (message?: string) => void
}

/** An image that can be replaced, never removed: a thumbnail button that opens the file dialog, or takes a drop. */
export const ImageSwap = ({ name, label, changed, onError }: ImageSwapProps) => {
  const { t } = useTranslation()
  const { control } = useFormContext()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const { getRootProps, getInputProps, isPending, error } = useImageDropUpload({
    name,
    logPrefix: 'Error uploading image:',
    setValueOptions: { shouldDirty: true },
  })
  const value = useWatch({ control, name })
  useEffect(() => onError(error), [error, onError])

  return (
    // The button inside is the only tab stop; the root still opens the file dialog on click
    <Box {...chakraProps(getRootProps({ tabIndex: -1 }))} css={styles.picker}>
      <input {...getInputProps()} />
      <chakra.button type='button' css={styles.pick} aria-label={label} title={label} aria-invalid={!!error}>
        {isPending ? (
          <chakra.span css={styles.thumb}>
            <InlineLoader />
          </chakra.span>
        ) : (
          <Image src={value} alt='' css={styles.thumb} data-changed={changed || undefined} />
        )}
        <chakra.span css={styles.pen} aria-hidden>
          <EditIcon />
        </chakra.span>
      </chakra.button>
    </Box>
  )
}

const Uploader = ({ getRootProps, getInputProps, isDragActive, loading, formats }: UploaderProps) => {
  const { t } = useTranslation()

  if (!formats) {
    formats = ['CSV', 'XLS', 'XLSX', 'ODS']
  }

  return (
    <Card.Root
      variant='dropzone'
      justifyContent='center'
      alignItems='center'
      gap='5'
      data-dragging={isDragActive || undefined}
      // The button inside is the only tab stop; the root still opens the file dialog on click
      {...chakraProps(getRootProps({ tabIndex: -1 }))}
    >
      <input {...getInputProps()} />
      <Flex justifyContent='center' alignItems='center' p='2'>
        <Icon color='fg.muted' as={UploadIcon} boxSize='icon.xl' />
      </Flex>
      <Box>
        {loading && !isDragActive ? (
          <InlineLoader />
        ) : (
          <Flex direction='column' align='center' gap='2' textAlign='center'>
            {/* A phone cannot drag, so the drag line and its 'or' hide there */}
            <Text textStyle='body-strong' hideBelow='md'>
              {isDragActive
                ? t('uploader.drop_here', { defaultValue: 'Drop the file here' })
                : t('uploader.drag_here', { defaultValue: 'Drag the file here' })}
            </Text>
            <Text textStyle='body-sm' color='fg.subtle' hideBelow='md'>
              {t('uploader.or', { defaultValue: 'or' })}
            </Text>
            <Button type='button'>{t('uploader.choose_file', { defaultValue: 'Choose a file' })}</Button>
            <Text textStyle='caption' color='fg.subtle'>
              {t('uploader.formats', { defaultValue: 'Formats: {{formats, list}}', formats })}
            </Text>
          </Flex>
        )}
      </Box>
    </Card.Root>
  )
}

export default Uploader
