import { Alert, type AlertRootProps, useSlotRecipe } from '@chakra-ui/react'
import type { ReactNode } from 'react'

type BallotNoticeProps = Omit<AlertRootProps, 'title' | 'layout'> & {
  icon?: ReactNode
  /** A button at the end; under the text, full width, on a phone. */
  action?: ReactNode
}

/** The band over the ballot: a save under way, saved or failed, or changes that were dropped. */
export const BallotNotice = ({ status = 'info', icon, action, children, ...props }: BallotNoticeProps) => {
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  return (
    <Alert.Root
      status={status}
      layout='notice'
      role='status'
      css={styles.band}
      data-tone={status}
      alignItems={action ? { md: 'center' } : undefined}
      {...props}
    >
      {/* The notice's icon is for `lg`; this band keeps it on a phone too. */}
      <Alert.Indicator display='inline-flex'>{icon}</Alert.Indicator>
      <Alert.Description flex='1' minW='0'>
        {children}
      </Alert.Description>
      {action}
    </Alert.Root>
  )
}
