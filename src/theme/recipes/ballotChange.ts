import { defineSlotRecipe } from '@chakra-ui/react'
import { touchTarget } from './touchTarget'

const line = { fontSize: 'item', lineHeight: 'moderate' } as const

// Before and now, their two words in one column.
const pair = {
  display: 'grid',
  gridTemplateColumns: '[minmax({sizes.12}, auto) minmax(0, 1fr)]',
  columnGap: '2',
  rowGap: '0.5',
  mt: '0.5',
  wordBreak: 'break-word',
  '& del, & ins': { textDecoration: 'none' },
  '& del': { color: 'fg.muted' },
} as const

// The voter's notice that the ballot was corrected while they are on it (board V4VoteEditVoter): an accent-tinted card
// over the step, with each text before and now and one button that takes it in. After the vote (`after: 'vote'`) the
// same card opens from the note of when the vote was edited.
export const BallotChange = defineSlotRecipe({
  slots: ['root', 'title', 'list', 'where', 'pair', 'images', 'when', 'image', 'end', 'note'],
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
    pair,
    images: { ...pair, rowGap: '2', mt: '1.5' },
    when: { color: 'fg.muted' },
    image: { maxW: '32', h: '16', objectFit: 'contain', objectPosition: 'left' },
    end: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '3' },
    note: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: '3',
      mt: '2',
      textStyle: 'body-sm',
      '& button': { ...touchTarget, minH: '8' },
    },
  },
  variants: { after: { vote: { root: { mt: '2', mb: '0' } } } },
})
