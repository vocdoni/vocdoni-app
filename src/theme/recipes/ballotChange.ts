import { defineSlotRecipe } from '@chakra-ui/react'

const line = { fontSize: 'item', lineHeight: 'moderate' } as const

// The voter's notice that the ballot was corrected while they are on it (board V4VoteEditVoter): an accent-tinted card
// over the step, with each text before and now and one button that takes it in.
export const BallotChange = defineSlotRecipe({
  slots: ['root', 'title', 'list', 'where', 'pair', 'when', 'image', 'end'],
  base: {
    root: {
      display: 'flex',
      flexDirection: 'column',
      gap: '3.5',
      mb: '7',
      p: '4',
      borderRadius: 'xl',
      bg: 'accent.subtle',
      color: 'fg',
      ...line,
    },
    title: { textStyle: 'ballot-rail-title' },
    list: { display: 'flex', flexDirection: 'column', gap: '3' },
    where: { fontSize: 'md', lineHeight: 'moderate', fontWeight: 'semibold' },
    // Before and now, their two words in one column.
    pair: {
      display: 'grid',
      gridTemplateColumns: '[minmax({sizes.12}, auto) minmax(0, 1fr)]',
      columnGap: '2',
      rowGap: '0.5',
      mt: '0.5',
      wordBreak: 'break-word',
      '& del, & ins': { textDecoration: 'none' },
    },
    when: { color: 'fg.muted' },
    image: { maxW: '32', h: '16', objectFit: 'contain', objectPosition: 'left' },
    end: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '3' },
  },
})
