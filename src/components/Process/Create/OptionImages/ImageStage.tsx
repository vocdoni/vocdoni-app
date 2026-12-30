import { Box, chakra, useSlotRecipe } from '@chakra-ui/react'
import type { ComponentProps, ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageStage as imageStageRecipe } from '~theme/recipes/imageStage'
import { type Area, OPTION_IMAGE_RATIO, type Size } from '~utils/images/geometry'
import { useElementSize } from '~utils/use-element-size'
import { stageLayout } from './stage-layout'
import { useFraming, useFramingGestures } from './useFraming'

type ImageStageProps = {
  ref: RefObject<HTMLDivElement>
  /** The size of the whole image, once it can be moved. */
  size: Size | undefined
  framing: ReturnType<typeof useFraming>
  picture: Pick<ComponentProps<'img'>, 'src' | 'onLoad' | 'onError'>
  /** What there is to say while there is no image to move. */
  children: ReactNode
}

/** The whole image behind a frame that does not move: what is inside it is what voters will see. */
export const ImageStage = ({ ref, size, framing, picture, children }: ImageStageProps) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ recipe: imageStageRecipe })()
  const box = useElementSize(ref)
  const layout = box && size && stageLayout(box, size, OPTION_IMAGE_RATIO, framing.framing)
  const { isHeld, handlers } = useFramingGestures(ref, layout?.frame.width, framing)

  return (
    <Box
      ref={ref}
      role='group'
      tabIndex={0}
      aria-label={t('image_adjust.stage', {
        defaultValue: 'Image inside the frame. Arrow keys move it, plus and minus zoom.',
      })}
      css={styles.root}
      data-ready={layout ? '' : undefined}
      data-held={isHeld ? '' : undefined}
      {...handlers}
    >
      {picture.src && (
        <chakra.img
          css={styles.picture}
          alt=''
          draggable={false}
          hidden={!layout}
          style={layout && placeOf(layout.picture)}
          {...picture}
        />
      )}
      {layout && (
        <Box css={styles.frame} style={placeOf(layout.frame)}>
          <Box css={styles.thirds} />
        </Box>
      )}
      {!size && <Box css={styles.message}>{children}</Box>}
    </Box>
  )
}

const placeOf = ({ x, y, width, height }: Area) => ({ left: x, top: y, width, height })
