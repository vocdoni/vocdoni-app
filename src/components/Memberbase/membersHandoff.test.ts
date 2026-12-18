import { membersImportPath, membersListPath, membersReviewPath } from './membersHandoff'

describe('membersHandoff paths', () => {
  it('opens the review queue on the members list', () => {
    expect(membersReviewPath).toBe(`${membersListPath}?view=review`)
  })

  it('opens the members of one import on the members list', () => {
    expect(membersImportPath('imp 1')).toBe(`${membersListPath}?import=imp+1`)
  })
})
