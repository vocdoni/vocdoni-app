import { renderToString } from 'react-dom/server'
import type { LegacyElection } from '~src/legacy/vochain-archive'
import PublicProcessSummaryView from './PublicSummary'

vi.mock('~components/Process/Archive/View', () => ({ default: () => <div>archive-view</div> }))
vi.mock('~components/Process/Summary', () => ({ ProcessSummary: () => <div>summary</div> }))
vi.mock('~components/Layout/LegalNotice', () => ({ default: () => null, StaticLegalNotice: () => null }))

// The archive view must be in the markup the server sends on its first pass, not behind a lazy fallback.
describe('archive summary page', () => {
  it('server-renders the archive view without a suspended boundary', () => {
    const html = renderToString(<PublicProcessSummaryView id='x' legacyElection={{} as LegacyElection} />)

    expect(html).toContain('archive-view')
    expect(html).not.toContain('<!--$!-->')
  })
})
