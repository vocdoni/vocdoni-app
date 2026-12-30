import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { avatarAnatomy } from '@chakra-ui/react/anatomy'
import { figureMark } from './figureMark'

// A person is a white disc with a control ring and ink initials. Chakra's three variants each paint their own
// fill and colour, so all of them restate the one look; sizes keep Chakra's names and dimensions.
const disc = {
  root: {
    bg: 'surface.control',
    color: 'fg',
    boxShadow: 'shadow.control',
    borderWidth: '[0]',
  },
} satisfies Partial<Record<string, SystemStyleObject>>

// Fills the tile, so it centres its own content; a block still, which `figureMark`'s trim needs.
const centred = { w: 'full', h: 'full', alignContent: 'center', textAlign: 'center' } as const
const ink = { ...centred, bg: 'fg', color: 'fg.inverted' } as const

// A logo is shown whole, wordmarks too, on the light tile of Layout/Logo: many are dark artwork with no background.
const logo = { objectFit: 'contain', bg: 'auth.logo.tile.bg' } as const

// A tile in a picker's row: 32px on a phone, 26px on a tablet, 22px from `lg`.
const listTile = {
  '--avatar-size': { base: 'sizes.8', md: 'sizes.tile', lg: 'sizes.tile.sm' },
  '--avatar-radius': { base: 'radii.md', md: 'radii.sm' },
  bg: 'transparent',
  boxShadow: '[none]',
} as const

export const Avatar = defineSlotRecipe({
  slots: avatarAnatomy.keys(),
  base: {
    // The initials are capitals with no descender, so they centre by their ink (figureMark).
    fallback: { fontWeight: 'semibold', ...figureMark },
  },
  variants: {
    variant: {
      solid: disc,
      subtle: disc,
      outline: disc,
      // Whoever is signed in: the disc with their initials, 32px on a touch screen and 28px from `lg`.
      person: { ...disc, fallback: { fontSize: 'xs', letterSpacing: 'none' } },
      // An organization without a logo: its initial on a square of ink. A logo covers the fallback, so only the
      // fallback is filled and dark artwork never lands on ink.
      tile: {
        image: logo,
        fallback: { ...ink, borderRadius: 'sm', textStyle: 'body-sm' },
      },
      // The same tile in a picker's row: 32px on a phone, 26px on a tablet, 22px from `lg`.
      'tile-list': {
        image: logo,
        fallback: {
          ...ink,
          fontSize: { base: 'item', md: 'sm', lg: 'xs' },
        },
      },
      // The mark of an action among those rows: an icon, ringed on a phone and bare in a dropdown.
      'tile-action': {
        fallback: {
          ...centred,
          color: { base: 'fg', md: 'fg.muted' },
          boxShadow: { base: '[inset 0 0 0 {borderWidths.hairline} {colors.border.emphasized}]', md: '[none]' },
          // Not `_icon`: it ties with the `Icon` recipe's own 16px.
          '& svg': {
            display: 'block',
            mx: 'auto',
            width: { base: '4.5', lg: '3.5' },
            height: { base: '4.5', lg: '3.5' },
          },
        },
      },
    },
  },
  // Compound variants, so no `size` or `shape` can draw a tile at another measure. The logo reads `--avatar-radius`.
  compoundVariants: [
    {
      variant: 'tile',
      css: {
        root: { '--avatar-size': 'sizes.tile', '--avatar-radius': 'radii.sm', bg: 'transparent', boxShadow: '[none]' },
      },
    },
    { variant: 'person', css: { root: { '--avatar-size': { base: 'sizes.8', lg: 'sizes.7' } } } },
    { variant: 'tile-list', css: { root: listTile } },
    { variant: 'tile-action', css: { root: listTile } },
  ],
})
