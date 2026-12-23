import {
  AvatarFallback,
  AvatarImage,
  AvatarRoot,
  Box,
  Button,
  Card,
  Flex,
  FieldRoot as FormControl,
  FieldRootProps as FormControlProps,
  FieldErrorText as FormErrorMessage,
  FieldLabel as FormLabel,
  Icon,
  IconButton,
  Text,
} from '@chakra-ui/react'
import { useState } from 'react'
import { DropzoneInputProps, DropzoneRootProps, FileRejection, useDropzone } from 'react-dropzone'
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { DeleteIcon, UploadIcon } from '~theme/icons'
import { useToast } from '~components/Toast'
import { InlineLoader } from '~components/ui/Loader'
import { useStoreImages } from '~queries/storage'
import { chakraProps } from '~utils/chakraProps'
import { DamagedImageError, MAX_IMAGE_BYTES, prepareLogo } from '~utils/images/prepare'
import { useLatestDrop } from './dropzone'
import { imageAccept, type ImageProblem, imageProblemMessage, imageProblemOf } from './image-problems'

export type UploaderProps = {
  getRootProps: <T extends DropzoneRootProps>(props?: T) => T
  getInputProps: <T extends DropzoneInputProps>(props?: T) => T
  isDragActive: boolean
  loading?: boolean
  formats?: string[]
}

export const AvatarUploader = (props: FormControlProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const storeImages = useStoreImages()
  const { watch, getValues, setValue } = useFormContext()
  const { busy: isUploading, start, isLatest, finish } = useLatestDrop()
  // Not an error of the form: the field is not registered, so it would never clear, and it would block saving
  const [problem, setProblem] = useState<ImageProblem>()

  const onDrop = async (files: File[], rejections: FileRejection[]) => {
    // An empty folder brings nothing at all
    if (!files.length && !rejections.length) return
    const refused = imageProblemOf(files, rejections)
    const drop = start(!refused)
    setProblem(refused)
    if (refused) return
    try {
      const [url] = await storeImages([await prepareLogo(files[0])], drop)
      if (!isLatest(drop)) return
      setValue('avatar', url)
      toast({
        title: t('image_upload.uploaded', { defaultValue: 'Image uploaded' }),
        type: 'success',
        duration: 3000,
        isClosable: true,
      })
    } catch (error) {
      if (!isLatest(drop)) return
      console.error('Error uploading the logo:', error)
      setProblem(error instanceof DamagedImageError ? 'damaged' : 'failed')
    } finally {
      finish(drop)
    }
  }
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: imageAccept,
    maxSize: MAX_IMAGE_BYTES,
    multiple: false,
  })

  const avatar = watch('avatar')
  const name = getValues('name')

  return (
    <FormControl invalid={!!problem} {...props}>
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
              {isUploading ? <InlineLoader /> : <Icon as={UploadIcon} boxSize='icon.lg' color='fg.muted' />}
            </Box>
            <Button variant='outline'>
              <Icon as={UploadIcon} boxSize='icon.sm' />
              {t('uploader.click_or_drag_and_drop_image', { defaultValue: 'Upload Image' })}
            </Button>
          </Flex>
        )}
      </Box>
      <FormErrorMessage role='alert'>
        {problem && imageProblemMessage(t, problem, { replacing: !!avatar })}
      </FormErrorMessage>
    </FormControl>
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
