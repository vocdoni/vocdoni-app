import { system } from '../system'
import { ImageStage } from './imageStage'

type Rules = Record<string, any>
const styles = system.sva(ImageStage)({}) as Record<string, Rules>
const slots = Object.fromEntries(Object.entries(styles).map(([slot, rules]) => [slot, rules['@layer recipes']]))

describe('ImageStage recipe', () => {
  it('takes the touches of the screen only once there is an image to move', () => {
    expect(slots.root.touchAction).toBeUndefined()
    expect(slots.root['&[data-ready]']).toMatchObject({ touchAction: 'none', cursor: 'grab' })
  })

  it('leaves the light to what is inside the frame', () => {
    expect(slots.frame.boxShadow).toContain('var(--chakra-colors-scrim-fg)')
    expect(slots.frame.boxShadow).toContain('var(--chakra-colors-scrim)')
  })

  it('shows the thirds only while the image is held', () => {
    expect(slots.thirds.opacity).toBe('0')
    expect(slots.thirds['[data-held] &'].opacity).toBe('var(--chakra-opacity-opaque)')
  })
})
