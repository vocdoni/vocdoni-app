import { buildReceipt } from './receipt'

describe('buildReceipt', () => {
  it('counts a full-name column as imported, not left out', () => {
    const items = buildReceipt({
      header: ['Nom complet', 'Quota'],
      autoTargets: ['fullName', 'skip'],
      targets: ['fullName', 'skip'],
      fixes: [],
      duplicatesLeftOut: 0,
    })

    expect(items).toContainEqual({ kind: 'matched', matched: 1, total: 2, columns: ['Nom complet'] })
    expect(items).toContainEqual({ kind: 'left_out', columns: ['Quota'] })
  })
})
