import { render, screen } from '~src/test-utils'
import { VideoPlayer } from './VideoPlayer'

// A player chunk that fails to load rejects the lazy import, which the boundary must catch.
vi.mock('react-player', () => {
  throw new Error('chunk load failed')
})

describe('VideoPlayer when the player chunk fails to load', () => {
  it('links to the video by its title and keeps the surrounding page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <>
        <VideoPlayer src='https://example.test/live' title='Board election' />
        <span>sibling</span>
      </>
    )

    const link = await screen.findByRole('link', { name: 'Board election' })
    expect(link).toHaveAttribute('href', 'https://example.test/live')
    expect(screen.getByText('sibling')).toBeInTheDocument()
  })

  it('links to a video written without its scheme on https', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<VideoPlayer src='youtu.be/x' title='Board election' />)

    expect(await screen.findByRole('link', { name: 'Board election' })).toHaveAttribute('href', 'https://youtu.be/x')
  })
})
