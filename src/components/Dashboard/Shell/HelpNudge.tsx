import { chakra, Icon, Portal, Tooltip, useSlotRecipe } from '@chakra-ui/react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { CloseIcon } from '~theme/icons'
import { useShell } from './ShellProvider'

// The bubble's edge sits 14px from the row; the positioner adds half the 9px arrow to the gutter.
const GUTTER = 14 - 9 / 2

type HelpNudgeProps = {
  rowRef: RefObject<HTMLButtonElement | null>
  onOpen: () => void
  /** "Not now". */
  onDismiss: () => void
}

/**
 * The quiet "Need help?" bubble beside the row. A tooltip's positioning, held open: unlike a popover it joins no
 * dismissable layer, so it never takes Escape from a menu or a dialog.
 */
export const HelpNudge = ({ rowRef, onOpen, onDismiss }: HelpNudgeProps) => {
  const { t } = useTranslation()
  const { sidebarRef } = useShell()
  const styles = useSlotRecipe({ key: 'tooltip' })({ variant: 'callout' })

  return (
    <Tooltip.Root
      open
      variant='callout'
      interactive
      closeOnEscape={false}
      closeOnClick={false}
      closeOnPointerDown={false}
      closeOnScroll={false}
      positioning={{ placement: 'right', gutter: GUTTER, getAnchorElement: () => rowRef.current }}
    >
      {/* In the sidebar, outside the rows that scroll: the next tab stop after the account, a few from the row */}
      <Portal container={sidebarRef}>
        <Tooltip.Positioner>
          <Tooltip.Content role='status'>
            <Tooltip.Arrow>
              <Tooltip.ArrowTip />
            </Tooltip.Arrow>
            <chakra.button type='button' css={styles.action} onClick={onOpen}>
              <chakra.span css={styles.title}>{t('help.nudge_title', { defaultValue: 'Need help?' })}</chakra.span>
              <chakra.span css={styles.description}>
                {t('help.nudge_text', { defaultValue: 'Write to us and we reply by email.' })}
              </chakra.span>
            </chakra.button>
            <chakra.span css={styles.dismiss}>
              <CloseButton
                variant='dismiss'
                size='mini'
                aria-label={t('help.not_now', { defaultValue: 'Not now' })}
                title={t('help.not_now', { defaultValue: 'Not now' })}
                onClick={() => {
                  onDismiss()
                  rowRef.current?.focus()
                }}
              >
                <Icon as={CloseIcon} />
              </CloseButton>
            </chakra.span>
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  )
}
