import { membersImportPath, membersListPath } from './membersHandoff'

describe('membersHandoff paths', () => {
  it('opens the members of one import on the members list', () => {
    expect(membersImportPath('imp 1')).toBe(`${membersListPath}?import=imp+1`)
  })
})
