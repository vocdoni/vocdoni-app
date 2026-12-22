import {
  Box,
  Button,
  Card,
  Flex,
  type FlexProps,
  HStack,
  Icon,
  IconButton,
  Image,
  Text,
  useSlotRecipe,
  VisuallyHidden,
} from '@chakra-ui/react'
import { type ReactNode, type Ref, type RefObject, useEffect, useId, useRef, useState } from 'react'
import { type FileRejection, useDropzone } from 'react-dropzone'
import { useTranslation } from 'react-i18next'
import { AddImageIcon, CloseIcon, ReplaceImageIcon, RetryIcon, WarningIcon } from '~theme/icons'
import { imageAccept, type ImageProblem, imageProblemMessage, imageProblemOf } from '~components/Layout/image-problems'
import { InlineLoader } from '~components/ui/Loader'
import { Tooltip } from '~components/ui/Tooltip'
import { chakraProps } from '~utils/chakraProps'
import { automaticCut, OPTION_IMAGE_RATIO } from '~utils/images/geometry'
import { MAX_IMAGE_BYTES } from '~utils/images/prepare'
import { retryButtonId, useOptionImage } from './useOptionImages'

/** A cut narrower than this is stretched on the voter's screen. */
const SHARP_WIDTH = 400

type OptionImageFieldProps = {
  questionIndex: number
  optionIndex: number
  /** The option's texts, which go under its image. */
  children: ReactNode
}

/** The inside of an option's card: its image as voters will see it, what has happened to it, and the texts. */
export const OptionImageField = ({ questionIndex, optionIndex, children }: OptionImageFieldProps) => {
  const { t } = useTranslation()
  const { image, slot, slotId, pick, retry, remove } = useOptionImage(questionIndex, optionIndex)
  const { refused, refuse, acceptAgain } = useRefusedFile()
  const messageId = useId()

  const isUploading = slot.status === 'uploading'
  const hasFailed = slot.status === 'failed'
  const stored = image?.thumbnail ?? image?.default
  // When a replacement fails, voters still get the image there was
  const picture = hasFailed && stored ? stored : (slot.pending ?? stored)
  const problem = refused?.problem ?? (slot.damaged ? 'damaged' : hasFailed ? 'failed' : undefined)
  const isStored = !!slotId && !!image && slot.status === 'idle' && !slot.damaged

  const onDrop = (files: File[], rejections: FileRejection[]) => {
    const problem = imageProblemOf(files, rejections)
    if (problem) return refuse(problem)
    // An empty folder brings nothing at all
    if (!files.length) return
    if (rootRef.current.contains(document.activeElement)) holdFocus()
    acceptAgain()
    pick(files[0])
  }
  const { getRootProps, getInputProps, isDragActive, open, rootRef } = useDropzone({
    onDrop,
    accept: imageAccept,
    maxSize: MAX_IMAGE_BYTES,
    multiple: false,
    noClick: true,
    noKeyboard: true,
  })
  const { nextStep, holdFocus } = useHeldFocus(rootRef, { isUploading, hasPicture: !!picture })
  const { isSmall, ...measured } = useSmallPicture(picture)

  const onRetry = () => {
    holdFocus()
    acceptAgain()
    retry()
  }
  const onRemove = () => {
    holdFocus()
    acceptAgain()
    remove()
  }

  return (
    <>
      <Box
        {...chakraProps(
          getRootProps({
            role: 'group',
            'aria-label': t('image_upload.alt', {
              defaultValue: 'Image for option {{number}}',
              number: optionIndex + 1,
            }),
            tabIndex: -1,
          })
        )}
        w='full'
        outline='none'
      >
        <input {...getInputProps({ 'aria-hidden': true })} />
        <VisuallyHidden role='status'>
          {isUploading && t('image_upload.uploading', { defaultValue: 'Uploading the image' })}
          {isStored && t('image_upload.uploaded', { defaultValue: 'Image uploaded' })}
        </VisuallyHidden>
        <Box data-choice-media>
          {picture ? (
            <Picture src={picture} isFaded={hasFailed && !stored} {...measured}>
              {(isDragActive || isUploading) && (
                <PictureScrim>
                  {isDragActive ? (
                    <Text textStyle='label'>
                      {t('image_upload.drop_replace', { defaultValue: 'Drop it here to replace it' })}
                    </Text>
                  ) : (
                    <InlineLoader />
                  )}
                </PictureScrim>
              )}
              {!isUploading && (
                <HStack position='absolute' bottom='2' right='2' gap='1.5'>
                  <Button ref={hasFailed ? undefined : nextStep} size='xs' variant='over-media' onClick={open}>
                    <Icon as={ReplaceImageIcon} />
                    {t('image_upload.change', { defaultValue: 'Change' })}
                  </Button>
                  <RemoveButton onClick={onRemove} />
                </HStack>
              )}
            </Picture>
          ) : (
            <UploadTile ref={nextStep} isDragging={isDragActive} isPreparing={isUploading} onClick={open} />
          )}
        </Box>
        {problem && (
          <Flex direction='column' align='start' gap='2' px='4' pt='3'>
            <Note key={refused?.times} id={messageId} role='alert' tone='error'>
              {imageProblemMessage(t, problem, { replacing: !!image })}
            </Note>
            {hasFailed && (
              <Button
                ref={nextStep}
                id={retryButtonId(slotId)}
                aria-describedby={messageId}
                size='xs'
                variant='outline'
                onClick={onRetry}
              >
                <Icon as={RetryIcon} />
                {t('image_upload.retry', { defaultValue: 'Try again' })}
              </Button>
            )}
          </Flex>
        )}
      </Box>
      <Box data-choice-body w='full'>
        {children}
        {isSmall && !isUploading && !problem && (
          <Note tone='warning' pt='1'>
            {t('image_upload.small', { defaultValue: 'Small image. It may look blurred.' })}
          </Note>
        )}
      </Box>
    </>
  )
}

/** The last file that was not even opened. It changes nothing else, so only its card knows about it. */
const useRefusedFile = () => {
  const [refused, setRefused] = useState<{ problem: ImageProblem; times: number }>()
  return {
    refused,
    // Counted, so that the same message is a new one, and is spoken again
    refuse: (problem: ImageProblem) => setRefused((before) => ({ problem, times: (before?.times ?? 0) + 1 })),
    acceptAgain: () => setRefused(undefined),
  }
}

/**
 * Keeps the focus in the card when the control that has it goes away: the group holds it, and gives it to the next
 * step as soon as there is one. If the user has moved on, it stays where they are.
 */
const useHeldFocus = (
  group: RefObject<HTMLElement>,
  { isUploading, hasPicture }: { isUploading: boolean; hasPicture: boolean }
) => {
  const nextStep = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isUploading || document.activeElement !== group.current) return
    nextStep.current?.focus({ preventScroll: true })
  }, [group, isUploading, hasPicture])

  return { nextStep, holdFocus: () => group.current.focus({ preventScroll: true }) }
}

/** Whether voters may see the picture blurred. It is known once it has loaded: until then its size is 0. */
const useSmallPicture = (src: string | undefined) => {
  const imageRef = useRef<HTMLImageElement>(null)
  const [small, setSmall] = useState<string>()

  const onLoad = () => {
    const { naturalWidth: width, naturalHeight: height } = imageRef.current
    const cut = automaticCut({ width, height }, OPTION_IMAGE_RATIO)
    setSmall(width > 0 && cut.width < SHARP_WIDTH ? src : undefined)
  }
  // A picture can have loaded before React listens to it
  useEffect(() => {
    if (imageRef.current?.complete) onLoad()
  }, [src])

  return { imageRef, onLoad, isSmall: !!src && small === src }
}

type PictureProps = {
  src: string
  isFaded: boolean
  imageRef: Ref<HTMLImageElement>
  onLoad: () => void
  /** What goes over it. */
  children: ReactNode
}

/** The option's picture, drawn and cut by the same recipe as the voter's. */
const Picture = ({ src, isFaded, imageRef, onLoad, children }: PictureProps) => {
  const styles = useChoiceStyles()
  return (
    <Box css={styles.skeleton} position='relative'>
      <Image
        ref={imageRef}
        css={styles.image}
        src={src}
        alt=''
        data-failed={isFaded ? '' : undefined}
        onLoad={onLoad}
      />
      {children}
    </Box>
  )
}

const PictureScrim = ({ children }: { children: ReactNode }) => <Box css={useChoiceStyles().imageScrim}>{children}</Box>

const useChoiceStyles = () => useSlotRecipe({ key: 'QuestionChoice' })({ context: 'card', layout: 'grid' })

const RemoveButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation()
  const label = t('image_upload.remove', { defaultValue: 'Remove image' })
  return (
    <Tooltip content={label} showArrow>
      <IconButton aria-label={label} size='xs' variant='over-media' onClick={onClick}>
        <Icon as={CloseIcon} />
      </IconButton>
    </Tooltip>
  )
}

type UploadTileProps = {
  ref: Ref<HTMLButtonElement>
  isDragging: boolean
  isPreparing: boolean
  onClick: () => void
}

/** Takes the picture's place while there is none. Nothing to press while the first one is on its way. */
const UploadTile = ({ ref, isDragging, isPreparing, onClick }: UploadTileProps) => {
  const { t } = useTranslation()
  const content = isDragging ? (
    <>
      <Icon as={AddImageIcon} boxSize='icon.lg' />
      <Text as='span' textStyle='label'>
        {t('image_upload.drop', { defaultValue: 'Drop it here' })}
      </Text>
    </>
  ) : isPreparing ? (
    <InlineLoader />
  ) : (
    <>
      <Icon as={AddImageIcon} boxSize='icon.lg' />
      <Text as='span' textStyle='label'>
        {t('image_upload.upload', { defaultValue: 'Upload an image' })}
      </Text>
      <Text as='span' textStyle='caption' color='fg.subtle'>
        {t('image_upload.formats', { defaultValue: 'JPG or PNG' })}
      </Text>
    </>
  )

  return (
    <Card.Root asChild variant='dropzone-frame' gap='1' data-dragging={isDragging ? '' : undefined}>
      {isPreparing ? (
        <div>{content}</div>
      ) : (
        <button ref={ref} type='button' onClick={onClick}>
          {content}
        </button>
      )}
    </Card.Root>
  )
}

type NoteProps = Pick<FlexProps, 'id' | 'role' | 'pt' | 'children'> & { tone: 'error' | 'warning' }

/** A short line about the image. */
const Note = ({ tone, children, ...props }: NoteProps) => (
  <Flex gap='1.5' color={`status.${tone}.fg`} {...props}>
    <Icon as={WarningIcon} mt='0.5' flexShrink='0' />
    <Text textStyle='body-sm' textWrap='pretty'>
      {children}
    </Text>
  </Flex>
)
