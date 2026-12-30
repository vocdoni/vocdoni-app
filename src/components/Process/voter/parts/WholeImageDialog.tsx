import { Box, Button, chakra, Dialog, Icon, Portal, Text, useSlotRecipe, VisuallyHidden } from '@chakra-ui/react'
import {
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SyntheticEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import { InlineLoader } from '~components/ui/Loader'
import { Markdown } from '~components/ui/Markdown'
import { EnlargeIcon, ReduceIcon } from '~theme/icons'
import { PictureView } from '~theme/recipes/pictureView'
import type { Size } from '~utils/images/geometry'
import { useElementSize } from '~utils/use-element-size'
import { keepInPlace, scalesFor } from '../closer-look'

/** A mouse that moves more than this while it is pressed is dragging. */
const PRESS_SLACK = 3

// The dialog's own weight, and nothing under the last paragraph: the header already leaves its room.
const descriptionComponents: ComponentProps<typeof Markdown>['components'] = {
  p: ({ children }) => <chakra.p _notLast={{ mb: '2' }}>{children}</chakra.p>,
}

type WholeImageProps = {
  src: string
  /** The option's name. */
  option: string
}

type WholeImageDialogProps = WholeImageProps & {
  description?: string
  /** Where the focus goes on closing. It has to be said: Safari does not focus the button that was pressed. */
  finalFocusEl: () => HTMLElement | null
  onClose: () => void
}

/** An option's image, whole. To be mounted only while it is open, so that the image is not downloaded before. */
export const WholeImageDialog = ({ option, description, finalFocusEl, onClose, src }: WholeImageDialogProps) => {
  const closeRef = useRef<HTMLButtonElement>(null)
  return (
    <Dialog.Root
      open
      size='picture'
      // Not the first control there is: that may be a link at the end of a long description
      initialFocusEl={() => closeRef.current}
      finalFocusEl={finalFocusEl}
      onOpenChange={({ open }) => !open && onClose()}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <DialogHeader
              title={option}
              description={description && <Markdown components={descriptionComponents}>{description}</Markdown>}
            />
            <Dialog.Body>
              <WholeImage src={src} option={option} />
            </Dialog.Body>
            <Dialog.CloseTrigger asChild>
              <CloseButton ref={closeRef} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

const WholeImage = ({ src, option }: WholeImageProps) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ recipe: PictureView })()
  const [image, setImage] = useState<Size>()
  const [hasFailed, setHasFailed] = useState(false)
  const areaRef = useRef<HTMLDivElement>(null)
  const { scale, canEnlarge, isEnlarged, toggle, toggleAt } = useCloserLook(image, areaRef)
  const { wasDragged, ...dragHandlers } = useMouseDrag(areaRef)

  const onLoad = ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: width, naturalHeight: height } = currentTarget
    // An SVG without a size loads, but there is nothing to draw
    if (!width || !height) return setHasFailed(true)
    setImage({ width, height })
  }

  return (
    <Box css={styles.root}>
      <Box
        ref={areaRef}
        css={styles.area}
        data-enlarged={isEnlarged ? '' : undefined}
        // Focusable, so that the arrow keys scroll it
        {...(isEnlarged && {
          role: 'group',
          tabIndex: 0,
          'aria-label': t('voter.image.enlarged', { defaultValue: 'Enlarged image. Scroll to see all of it.' }),
        })}
        {...dragHandlers}
      >
        {!hasFailed && (
          <chakra.img
            css={styles.picture}
            src={src}
            alt={t('voter.image.whole', { defaultValue: 'Whole image of {{option}}', option })}
            hidden={!image}
            draggable={false}
            onLoad={onLoad}
            onError={() => setHasFailed(true)}
            onClick={(event) => !wasDragged() && toggleAt(event)}
            style={
              image && {
                width: image.width * scale,
                height: image.height * scale,
                cursor: canEnlarge ? (isEnlarged ? 'grab' : 'zoom-in') : undefined,
              }
            }
          />
        )}
        {hasFailed ? (
          <Text css={styles.message} role='alert'>
            {t('voter.image.load_failed', { defaultValue: 'The image could not be loaded.' })}
          </Text>
        ) : (
          !image && (
            <Box css={styles.message}>
              <InlineLoader />
              <VisuallyHidden>{t('loading')}</VisuallyHidden>
            </Box>
          )
        )}
      </Box>
      {canEnlarge && (
        <Button size='xs' variant='over-media' css={styles.action} onClick={toggle}>
          <Icon as={isEnlarged ? ReduceIcon : EnlargeIcon} />
          {isEnlarged
            ? t('voter.image.reduce', { defaultValue: 'Reduce' })
            : t('voter.image.enlarge', { defaultValue: 'Enlarge' })}
        </Button>
      )}
    </Box>
  )
}

/** Whether the image is drawn whole or enlarged, how large that is, and what part of it is seen. */
const useCloserLook = (image: Size | undefined, areaRef: RefObject<HTMLElement>) => {
  const area = useElementSize(areaRef)
  const [wantsEnlarged, setWantsEnlarged] = useState(false)
  const start = useRef({ left: 0, top: 0 })
  const { fit, near, canEnlarge } = image && area ? scalesFor(image, area) : { fit: 0, near: 0, canEnlarge: false }
  const isEnlarged = wantsEnlarged && canEnlarge

  // It can only be scrolled once it has been drawn enlarged
  useLayoutEffect(() => {
    if (isEnlarged) scrollArea(areaRef.current, start.current)
  }, [areaRef, isEnlarged])

  const change = (point: { x: number; y: number }, place: { x: number; y: number }) => {
    start.current = keepInPlace(image, near, point, place)
    setWantsEnlarged(!isEnlarged)
  }

  return {
    scale: isEnlarged ? near : fit,
    canEnlarge,
    isEnlarged,
    /** From the top, centred across. */
    toggle: () => change({ x: 0.5, y: 0 }, { x: area.width / 2, y: 0 }),
    /** The pressed point stays under the pointer. */
    toggleAt: ({ currentTarget, clientX, clientY }: MouseEvent<HTMLElement>) => {
      if (!canEnlarge) return
      const picture = currentTarget.getBoundingClientRect()
      const corner = areaRef.current.getBoundingClientRect()
      change(
        { x: (clientX - picture.left) / picture.width, y: (clientY - picture.top) / picture.height },
        { x: clientX - corner.left, y: clientY - corner.top }
      )
    },
  }
}

const scrollArea = (area: HTMLElement, { left, top }: { left: number; top: number }) => {
  area.scrollLeft = left
  area.scrollTop = top
}

/** Moves the area with the mouse. A finger already does: the browser scrolls by itself. */
const useMouseDrag = (areaRef: RefObject<HTMLElement>) => {
  const press = useRef({ x: 0, y: 0, left: 0, top: 0, moved: false })

  return {
    /** Whether the press that has just ended moved the image, and so was not meant to enlarge or reduce it. */
    wasDragged: () => press.current.moved,
    onPointerDown: ({ clientX, clientY }: PointerEvent) => {
      const { scrollLeft, scrollTop } = areaRef.current
      press.current = { x: clientX, y: clientY, left: scrollLeft, top: scrollTop, moved: false }
    },
    onPointerMove: ({ clientX, clientY, buttons, pointerId, pointerType }: PointerEvent) => {
      if (pointerType !== 'mouse' || buttons !== 1) return
      const { x, y, left, top, moved } = press.current
      if (!moved) {
        if (Math.hypot(clientX - x, clientY - y) <= PRESS_SLACK) return
        press.current.moved = true
        areaRef.current.setPointerCapture(pointerId)
      }
      scrollArea(areaRef.current, { left: left - (clientX - x), top: top - (clientY - y) })
    },
  }
}
