import { Flex, Stack, Text, type StackProps } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { CensusRuler, type RulerProps } from './CensusRuler'

export type TurnoutBarProps = RulerProps &
  Omit<StackProps, 'children'> & {
    /** The visible line over the bar, e.g. "184 of 312 voted" (a quieter note may follow inside it). */
    caption: ReactNode
    /** The share that voted, already formatted ("59%"), at the end of the caption line. */
    share?: ReactNode
    /** A note in words at the end of the caption line, e.g. "Abstention: 21, 8%". */
    aside?: ReactNode
  }

/**
 * "184 of 312 voted" and its share over a CensusRuler, with the same ruler props: a live vote's row, an open
 * question. The caption sits 8px over the track below `lg` and 6px over the ruler's box from `lg`.
 */
export const TurnoutBar = ({ caption, share, aside, value, max, label, closed, layout, ...props }: TurnoutBarProps) => (
  <Stack gap={{ base: '2', lg: '1.5' }} minW='0' {...props}>
    {/* A note in words drops under the caption when the line has no room for both. */}
    <Flex justify='space-between' align='baseline' columnGap='3' wrap={aside === undefined ? 'nowrap' : 'wrap'}>
      <Text textStyle='bar-caption' minW='0'>
        {caption}
      </Text>
      {share !== undefined && (
        <Text textStyle='figure' color='fg.subtle'>
          {share}
        </Text>
      )}
      {aside !== undefined && (
        <Text textStyle={{ base: 'body', lg: 'body-sm' }} color='fg.subtle'>
          {aside}
        </Text>
      )}
    </Flex>
    <CensusRuler {...{ value, max, label, closed, layout }} />
  </Stack>
)
