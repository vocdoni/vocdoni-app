import { renderToString } from 'react-dom/server'
import type { LegacyElection } from '~src/legacy/vochain-archive'
import PublicProcessPage from './PublicPage'

vi.mock('~components/Process/Archive/View', () => ({ default: () => <div>archive-view</div> }))
vi.mock('~components/Process/voter/VoterPage', () => ({ VoterPage: () => <div>voter-page</div> }))
vi.mock('~components/Layout/LegalNotice', () => ({ StaticLegalNotice: () => null }))

// The archive view must be in the markup the server sends on its first pass, not behind a lazy fallback.
describe('archive process page', () => {
  it('server-renders the archive view without a suspended boundary', () => {
    const html = renderToString(<PublicProcessPage id='x' legacyElection={{} as LegacyElection} />)

    expect(html).toContain('archive-view')
    expect(html).not.toContain('<!--$!-->')
  })
})
