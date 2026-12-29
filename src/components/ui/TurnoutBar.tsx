import { Grid, Text, type GridProps } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { CensusRuler, type RulerProps } from './CensusRuler'

export type TurnoutBarProps = RulerProps &
  Omit<GridProps, 'children'> & {
    /** The visible line over the bar, e.g. "184 of 312 voted" (a quieter note may follow inside it). */
    caption: ReactNode
    /** The share that voted, already formatted ("59%"), at the end of the caption line. */
    share?: ReactNode
    /**
     * What the empty part of the bar counts, e.g. "Abstention: 17, 8%": at the end of the caption line from `lg`, in
     * place of `share` (which the caption then says), and under the bar below it.
     */
    rest?: ReactNode
  }

/**
 * "184 of 312 voted" and its share over a CensusRuler, with the same ruler props: a live vote's row, an open
 * question. The caption sits 8px over the track below `lg` and 6px over the ruler's box from `lg`.
 */
export const TurnoutBar = ({ caption, share, rest, value, max, label, closed, layout, ...props }: TurnoutBarProps) => (
  <Grid
    templateColumns='[minmax(0, 1fr) auto]'
    templateAreas={{
      base: `"caption share" "bar bar"${rest ? ' "rest rest"' : ''}`,
      lg: `"caption ${rest ? 'rest' : 'share'}" "bar bar"`,
    }}
    columnGap='3'
    rowGap={{ base: '2', lg: '1.5' }}
    alignItems='baseline'
    minW='0'
    {...props}
  >
    <Text gridArea='caption' textStyle='bar-caption' minW='0'>
      {caption}
    </Text>
    {share !== undefined && (
      <Text gridArea='share' hideFrom={rest ? 'lg' : undefined} textStyle='figure' color='fg.subtle'>
        {share}
      </Text>
    )}
    <CensusRuler gridArea='bar' {...{ value, max, label, closed, layout }} />
    {rest && (
      <Text gridArea='rest' textStyle={{ base: 'body', lg: 'control' }} whiteSpace={{ lg: 'nowrap' }}>
        {rest}
      </Text>
    )}
  </Grid>
)
