import {
  Alert,
  Button,
  Dialog,
  HStack,
  Icon,
  IconButton,
  Portal,
  Slider,
  Text,
  VisuallyHidden,
  VStack,
} from '@chakra-ui/react'
import { useMutation } from '@tanstack/react-query'
import { type RefObject, type SyntheticEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { imageProblemMessage } from '~components/Layout/image-problems'
import { DialogHeader } from '~components/ui/DialogHeader'
import { InlineLoader } from '~components/ui/Loader'
import { useStoredImage } from '~queries/storage'
import { AddIcon, RetryIcon, SubtractIcon } from '~theme/icons'
import {
  type Area,
  areaOf,
  canZoom,
  largestZoom,
  OPTION_IMAGE_RATIO,
  sharesOf,
  type Size,
} from '~utils/images/geometry'
import { prepareCut } from '~utils/images/prepare'
import type { OptionImage } from '../common'
import { ImageStage } from './ImageStage'
import type { ImageFiles } from './slots'
import { useFraming } from './useFraming'

type AdjustmentProps = {
  image: OptionImage
  onClose: () => void
  /** Gets the new cut, over the same whole image. Not called when nothing has changed. */
  onSave: (files: ImageFiles) => void
}

type AdjustImageDialogProps = AdjustmentProps & {
  /** Where the focus goes on closing. It has to be said: Safari does not focus the button that was pressed. */
  finalFocusEl: () => HTMLElement | null
}

/** Chooses which part of an option's image voters see. To be mounted only while it is open. */
export const AdjustImageDialog = ({ image, finalFocusEl, onClose, onSave }: AdjustImageDialogProps) => {
  const { t } = useTranslation()
  // The one it was opened with: if an upload replaces it meanwhile, the cut would be of another picture
  const [opened] = useState(image)
  const stageRef = useRef<HTMLDivElement>(null)

  return (
    <Dialog.Root
      open
      size='lg'
      initialFocusEl={() => stageRef.current}
      finalFocusEl={finalFocusEl}
      onOpenChange={({ open }) => !open && onClose()}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <DialogHeader
              title={t('image_adjust.title', { defaultValue: 'Adjust the image' })}
              description={t('image_adjust.description', {
                defaultValue: 'Drag the image and zoom in. Voters will see what is inside the frame.',
              })}
            />
            <Adjustment stageRef={stageRef} image={opened} onClose={onClose} onSave={onSave} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

/** Apart from the dialog, which then does not render again each time the image moves. */
const Adjustment = ({
  stageRef,
  image,
  onClose,
  onSave,
}: AdjustmentProps & { stageRef: RefObject<HTMLDivElement> }) => {
  const { t } = useTranslation()
  const { blob, size, hasFailed, retry, picture } = useWholeImage(image.default)
  const framing = useFraming(image, size)
  const saveRef = useRef<HTMLButtonElement>(null)
  // `always`: it needs no connection
  const cutting = useMutation({ mutationFn: (area: Area) => prepareCut(blob, area), networkMode: 'always' })

  // For the controls that their own press disables or takes away
  const focusStage = () => stageRef.current.focus({ preventScroll: true })
  useEffect(() => {
    if (cutting.isError && document.activeElement === stageRef.current) saveRef.current.focus()
  }, [stageRef, cutting.isError])

  const save = () => {
    if (!framing.hasChanged) return onClose()
    const area = areaOf(size, OPTION_IMAGE_RATIO, framing.framing)
    focusStage()
    cutting.mutate(area, {
      // Not called once the dialog has been closed
      onSuccess: (cut) => {
        onSave({ whole: image.default, cut, ...(!framing.isAutomatic && { area: sharesOf(area, size) }) })
        onClose()
      },
    })
  }

  return (
    <>
      <Dialog.Body>
        <VStack align='stretch' gap='3'>
          <ImageStage ref={stageRef} size={size} framing={framing} picture={picture}>
            {hasFailed ? (
              <>
                <Text role='alert'>
                  {t('image_adjust.load_failed', { defaultValue: 'The image could not be loaded.' })}
                </Text>
                <Button
                  size='xs'
                  variant='outline'
                  onClick={() => {
                    focusStage()
                    retry()
                  }}
                >
                  <Icon as={RetryIcon} />
                  {t('image_upload.retry', { defaultValue: 'Try again' })}
                </Button>
              </>
            ) : (
              <>
                <InlineLoader />
                <VisuallyHidden>{t('loading')}</VisuallyHidden>
              </>
            )}
          </ImageStage>
          <ZoomControls size={size} framing={framing} />
          {cutting.isError && (
            <Alert.Root role='alert' status='error' layout='compact'>
              <Alert.Indicator />
              <Alert.Description>{imageProblemMessage(t, 'damaged', { replacing: false })}</Alert.Description>
            </Alert.Root>
          )}
        </VStack>
      </Dialog.Body>
      <Dialog.Footer flexWrap='wrap'>
        <Button
          variant='ghost'
          me='auto'
          disabled={!size || framing.isAutomatic}
          onClick={() => {
            focusStage()
            framing.reset()
          }}
        >
          {t('image_adjust.reset', { defaultValue: 'Reset' })}
        </Button>
        {/* Together, so that where the three do not fit it is "Reset" that gets a line of its own */}
        <HStack gap='3' flexWrap='wrap' justify='flex-end'>
          <Button variant='outline' onClick={onClose}>
            {t('cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button ref={saveRef} disabled={!size} loading={cutting.isPending} onClick={save}>
            {t('image_adjust.save', { defaultValue: 'Save' })}
          </Button>
        </HStack>
      </Dialog.Footer>
    </>
  )
}

type ZoomControlsProps = { size: Size | undefined; framing: ReturnType<typeof useFraming> }

const ZoomControls = ({ size, framing: { framing, zoomBy, zoomTo } }: ZoomControlsProps) => {
  const { t } = useTranslation()
  const isEnabled = !!size && canZoom(size, OPTION_IMAGE_RATIO)

  return (
    <>
      <HStack gap='3'>
        <IconButton
          aria-label={t('image_adjust.zoom_out', { defaultValue: 'Zoom out' })}
          size='xs'
          variant='outline'
          disabled={!isEnabled}
          onClick={() => zoomBy(1 / 1.2)}
        >
          <Icon as={SubtractIcon} />
        </IconButton>
        <Slider.Root
          flex='1'
          aria-label={[t('image_adjust.zoom', { defaultValue: 'Zoom' })]}
          getAriaValueText={({ value }) => `${Math.round(value * 100)}%`}
          min={1}
          // With equal ends the thumb would have no place
          max={isEnabled ? largestZoom(size, OPTION_IMAGE_RATIO) : 2}
          step={0.05}
          value={[framing?.zoom ?? 1]}
          disabled={!isEnabled}
          onValueChange={({ value: [zoom] }) => zoomTo(zoom)}
        >
          <Slider.Control>
            <Slider.Track>
              <Slider.Range />
            </Slider.Track>
            <Slider.Thumb index={0} />
          </Slider.Control>
        </Slider.Root>
        <IconButton
          aria-label={t('image_adjust.zoom_in', { defaultValue: 'Zoom in' })}
          size='xs'
          variant='outline'
          disabled={!isEnabled}
          onClick={() => zoomBy(1.2)}
        >
          <Icon as={AddIcon} />
        </IconButton>
      </HStack>
      {size && !isEnabled && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('image_adjust.too_small', { defaultValue: 'This image is too small to zoom in.' })}
        </Text>
      )}
    </>
  )
}

/** The stored image: its bytes, to cut them, and its size, which is known once the browser has opened it. */
const useWholeImage = (url: string) => {
  const { data: blob, isFetching, isPending, isError, refetch } = useStoredImage(url)
  const [src, setSrc] = useState<string>()
  const [measured, setMeasured] = useState<{ src: string; size: Size }>()

  // Made and let go in the same effect, as React may run it twice
  useLayoutEffect(() => {
    if (!blob) return undefined
    const objectUrl = URL.createObjectURL(blob)
    setSrc(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  const isMeasured = !!src && measured?.src === src
  // In this order: while it is tried again, what is known is from the time before
  const isLoading = isFetching || isPending || (!isError && !isMeasured)
  const canBeSeen = !isLoading && !isError && measured.size.width > 0 && measured.size.height > 0

  return {
    blob,
    size: canBeSeen ? measured.size : undefined,
    hasFailed: !isLoading && !canBeSeen,
    retry: () => void refetch(),
    picture: {
      src,
      onLoad: ({ currentTarget }: SyntheticEvent<HTMLImageElement>) =>
        setMeasured({ src, size: { width: currentTarget.naturalWidth, height: currentTarget.naturalHeight } }),
      onError: () => setMeasured({ src, size: { width: 0, height: 0 } }),
    },
  }
}
