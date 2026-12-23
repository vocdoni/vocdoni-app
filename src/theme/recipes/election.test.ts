import { system } from '../system'
import { ElectionResults, QuestionChoice, QuestionsConfirmation, QuestionsTypeBadge, Voted } from './election'
import { link } from './typography'

describe('ElectionResults recipe', () => {
  it('keeps result questions stacked vertically', () => {
    expect(ElectionResults.base.wrapper.gridTemplateColumns).toBe('1fr')
  })

  it('styles the vote id link inside the Voted notice', () => {
    // The link recipe's look: Fil's accent text, without an underline.
    expect(Voted.base.description).toHaveProperty(['& a', 'color'], link.base?.color)
    expect(Voted.base.description).toHaveProperty(['& a', 'textDecoration'], link.base?.textDecoration)
  })

  it('lets a long vote id wrap when it has no explorer link', () => {
    expect(Voted.base.description).toHaveProperty('overflowWrap', 'anywhere')
  })
})

describe('QuestionChoice recipe', () => {
  const card = QuestionChoice.variants.context.card.wrapper

  it('draws the chosen option as a second ring of the border colour on the accent tint', () => {
    const checked = card['&[data-state="checked"]']
    expect(checked.borderColor).toBe('colorPalette.solid')
    expect(checked.boxShadow).toContain('colorPalette.solid')
    expect(checked.bg).toBe('accent.subtle')
  })

  // A colour too pale for the page keeps its shape with the control line: outside the chosen option's 2px ring, and
  // inside the chosen disc and the checked box.
  it('edges the chosen option, its disc and its box when the colour needs it', () => {
    const edge = 'var(--chakra-colors-color-palette-solid-edge, transparent)'
    expect(card['&[data-state="checked"]'].boxShadow).toBe(
      `[0 0 0 {borderWidths.hairline} {colors.colorPalette.solid}, 0 0 0 {borderWidths.thick} ${edge}]`
    )
    expect(QuestionChoice.base.wrapper['&[data-state="checked"] [data-choice-mark]'].boxShadow).toBe(
      `[inset 0 0 0 {borderWidths.hairline} ${edge}]`
    )
    const box = card['& [data-choice-control][data-control-type="checkbox"]']['&[data-state="checked"]']
    expect(box.boxShadow).toBe(`[inset 0 0 0 {borderWidths.hairline} ${edge}]`)
  })

  // The checked fill replaces the 1.5px outline, so the box keeps its size and its edge sits on the outside.
  it('drops the outline of a checked checkbox option, so the box does not shrink', () => {
    const box = card['& [data-choice-control][data-control-type="checkbox"]']['&[data-state="checked"]']
    expect(box.borderWidth).toBe('[0]')
  })

  it('pads the option vertically, so a wrapped label or description does not touch the border', () => {
    expect(card).toMatchObject({ minH: '16', py: '3' })
  })

  it('keeps the keyboard focus visible on the whole option', () => {
    expect(card['&:has(input:focus-visible)'].outlineStyle).toBe('solid')
  })
})

describe('QuestionChoice image', () => {
  const styles = system.sva(system.getSlotRecipe('QuestionChoice'))({ context: 'editor', layout: 'grid' })
  const layer = (slot: unknown) => (slot as Record<string, Record<string, unknown>>)['@layer recipes']

  it('fades an image that failed to upload, and no other', () => {
    expect(layer(styles.image)['&[data-failed]']).toEqual({ opacity: 'var(--chakra-opacity-failed)' })
    expect(layer(styles.image).opacity).toBeUndefined()
  })

  it('dims the whole image, cut as the image is, under what is said over it', () => {
    expect(layer(styles.imageScrim)).toMatchObject({
      position: 'absolute',
      inset: 'var(--chakra-spacing-0)',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--chakra-colors-scrim)',
      color: 'var(--chakra-colors-scrim-fg)',
      borderTopLeftRadius: layer(styles.image).borderTopLeftRadius,
      borderTopRightRadius: layer(styles.image).borderTopRightRadius,
    })
  })
})

// The organiser has to see what the voter gets, so both cards come from one place.
describe('QuestionChoice with an image, in the editor and for the voter', () => {
  type Rules = Record<string, any>
  const choice = system.sva(system.getSlotRecipe('QuestionChoice'))
  const layer = (context: 'editor' | 'voter', slot: string): Rules =>
    (choice({ context, layout: 'grid' }) as Rules)[slot]['@layer recipes']
  // What a rule says from 1024px, where the widest step of the editor's text applies
  const fromLg = (rules: Rules, property: string) => {
    const media = Object.keys(rules).find((name) => name.startsWith('@media') && name.includes('min-width: 64rem'))
    return rules[media]?.[property] ?? rules[property]
  }

  it('has the same room around the image and the texts', () => {
    const [editor, voter] = [layer('editor', 'wrapper'), layer('voter', 'wrapper')]
    expect(editor.padding).toBe('var(--chakra-spacing-2)')
    expect(voter.padding).toBe(editor.padding)
    const room = { marginBottom: 'var(--chakra-spacing-2)', borderRadius: 'var(--chakra-radii-md)' }
    expect(editor['& [data-choice-media]']).toMatchObject(room)
    expect(voter['& [data-choice-media]']).toMatchObject(room)
    const texts = { padding: 'var(--chakra-spacing-0)', gap: 'var(--chakra-spacing-0\\.5)' }
    expect(editor['& [data-choice-body]']).toMatchObject(texts)
    expect(voter['& [data-choice-body]']).toMatchObject(texts)
  })

  it.each(['label', 'description'])('sets the %s in the same type from lg', (slot) => {
    const [editor, voter] = [layer('editor', slot), layer('voter', slot)]
    expect(fromLg(editor, 'fontSize')).toBeTruthy()
    for (const property of ['fontSize', 'fontWeight', 'color']) {
      expect(fromLg(editor, property)).toEqual(fromLg(voter, property))
    }
  })

  it('gives the description room for two lines, and for the padding under it that is also its own', () => {
    expect(layer('editor', 'wrapper')['& [data-choice-body] [role="textbox"]']).toMatchObject({
      minHeight: 'calc(2lh + var(--chakra-spacing-2))',
      paddingBottom: 'var(--chakra-spacing-2)',
    })
  })

  it('types them at 16px on a phone, so iOS does not zoom', () => {
    expect(layer('editor', 'label').fontSize).toBe('var(--chakra-font-sizes-lg)')
    expect(layer('editor', 'description').fontSize).toBe('var(--chakra-font-sizes-lg)')
  })
})

describe('QuestionsTypeBadge recipe', () => {
  it('is a ringed tag, not a filled pill', () => {
    expect(QuestionsTypeBadge.base.box.borderColor).toBe('border.emphasized')
    expect(QuestionsTypeBadge.base.box.bg).toBeUndefined()
  })
})

describe('QuestionsConfirmation recipe', () => {
  it('draws the confirmed answer as the success mark disc', () => {
    expect(QuestionsConfirmation.base.check).toMatchObject({
      borderRadius: 'full',
      bg: 'status.success.mark',
      color: 'status.success.contrast',
    })
  })
})
