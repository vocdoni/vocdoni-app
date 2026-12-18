import type { MemberCheckRow, MemberCheckStatus } from '~queries/member-imports'
import type { MemberLabel } from '~src/queries/labels'
import { buildLabelPlan, type LabelChoice, type LabelPlanInput, columnLabelValues, resolveLabelRefs } from './labelPlan'

const label = (id: string, name: string): MemberLabel => ({
  id,
  name,
  membersCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const verdict = (status: MemberCheckStatus, extra: Partial<MemberCheckRow> = {}): MemberCheckRow => ({
  status,
  ...extra,
})

const choice = (overrides: Partial<LabelChoice> = {}): LabelChoice => ({
  labelIds: [],
  newName: null,
  scope: 'new',
  ...overrides,
})

const input = (overrides: Partial<LabelPlanInput> = {}): LabelPlanInput => ({
  labels: [],
  max: 10,
  rowCount: 0,
  verdicts: [],
  choice: choice(),
  ...overrides,
})

describe('buildLabelPlan scope', () => {
  const verdicts = [verdict('new'), verdict('changed', { memberId: 'm1' }), verdict('new')]

  it('puts the box labels on the new rows only, with scope new', () => {
    const plan = buildLabelPlan(
      input({ labels: [label('l1', 'Board')], rowCount: 3, verdicts, choice: choice({ labelIds: ['l1'] }) })
    )
    expect(plan.labels).toEqual([])
    expect(plan.rows).toEqual([
      { row: 0, labels: [{ id: 'l1' }] },
      { row: 2, labels: [{ id: 'l1' }] },
    ])
    expect(plan.reached).toBe(2)
    expect(plan.members).toEqual({ total: 3, new: 2 })
  })

  it('puts the box labels on the request for every row, with scope all', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rowCount: 3,
        verdicts,
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.labels).toEqual([{ id: 'l1' }])
    expect(plan.rows).toEqual([])
    expect(plan.reached).toBe(3)
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 3 }])
  })
})

describe('buildLabelPlan names', () => {
  it('creates a typed new label once, and uses the existing one when the name is taken', () => {
    const taken = buildLabelPlan(
      input({ labels: [label('l1', 'Board')], choice: choice({ newName: ' board ', scope: 'all' }) })
    )
    expect(taken.create).toEqual([])
    expect(taken.labels).toEqual([{ id: 'l1' }])

    const fresh = buildLabelPlan(input({ choice: choice({ newName: 'Soci', scope: 'all' }) }))
    expect(fresh.create).toEqual(['Soci'])
    expect(fresh.labels).toEqual([{ name: 'Soci' }])
  })

  it('does not create a name the name rules refuse', () => {
    const plan = buildLabelPlan(input({ choice: choice({ newName: 'x'.repeat(29) }) }))
    expect(plan.create).toEqual([])
    expect(plan.invalid).toEqual(['x'.repeat(29)])
  })
})

describe('buildLabelPlan column values', () => {
  it('gives each row the picked values, and dedupes names that differ in case', () => {
    const plan = buildLabelPlan(
      input({
        rowCount: 4,
        column: { values: ['Soci', 'soci', '', 'Simpatitzant'], picked: ['Soci'] },
        verdicts: [verdict('new'), verdict('new'), verdict('new'), verdict('new')],
      })
    )
    expect(plan.create).toEqual(['Soci'])
    expect(plan.rows).toEqual([
      { row: 0, labels: [{ name: 'Soci' }] },
      { row: 1, labels: [{ name: 'Soci' }] },
    ])
  })

  it('gives a column value of an existing label its id', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Soci')],
        rowCount: 1,
        column: { values: ['soci'], picked: ['soci'] },
        verdicts: [verdict('new')],
      })
    )
    expect(plan.create).toEqual([])
    expect(plan.rows).toEqual([{ row: 0, labels: [{ id: 'l1' }] }])
  })

  it('merges a column value with the box name, so both give the same label', () => {
    const plan = buildLabelPlan(
      input({
        rowCount: 2,
        choice: choice({ newName: 'Soci', scope: 'all' }),
        column: { values: ['Soci', 'Amics'], picked: ['Soci'] },
      })
    )
    expect(plan.create).toEqual(['Soci'])
    expect(plan.rows).toEqual([{ row: 0, labels: [{ name: 'Soci' }] }])
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 2 }])
  })
})

describe('buildLabelPlan counts', () => {
  it('counts an existing label only where the check says the member gets it new', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rowCount: 2,
        verdicts: [
          verdict('changed', { memberId: 'm1', newLabels: ['l1'] }),
          verdict('unchanged', { memberId: 'm2', newLabels: [] }),
        ],
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 1 }])
  })

  it('counts every targeted row when the check gives no newLabels', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rowCount: 2,
        verdicts: [verdict('new'), verdict('changed', { memberId: 'm1' })],
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 2 }])
  })

  it('counts a label that will be created for every targeted row', () => {
    const plan = buildLabelPlan(
      input({
        rowCount: 2,
        verdicts: [verdict('new'), verdict('changed', { memberId: 'm1' })],
        choice: choice({ newName: 'Soci' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 1 }])
  })
})

describe('buildLabelPlan room', () => {
  it('flags no room when the new labels exceed the free slots', () => {
    const plan = buildLabelPlan(
      input({ labels: [label('l1', 'Board')], max: 2, choice: choice({ newName: 'Soci', scope: 'all' }) })
    )
    expect(plan.free).toBe(1)
    expect(plan.noRoom).toBe(false)

    const full = buildLabelPlan(
      input({ labels: [label('l1', 'Board'), label('l2', 'Amics')], max: 2, choice: choice({ newName: 'Soci' }) })
    )
    expect(full.free).toBe(0)
    expect(full.noRoom).toBe(true)
  })
})

describe('resolveLabelRefs', () => {
  it('turns the created names into the ids the server gave them', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rowCount: 2,
        column: { values: ['Soci', 'Board'], picked: ['Soci', 'Board'] },
        verdicts: [verdict('new'), verdict('new')],
        choice: choice({ newName: 'Amics', scope: 'all' }),
      })
    )
    const resolved = resolveLabelRefs(plan, { Amics: 'l2', Soci: 'l3' })
    expect(resolved.labels).toEqual(['l2'])
    expect(resolved.rows).toEqual([
      { row: 0, labels: ['l3'] },
      { row: 1, labels: ['l1'] },
    ])
  })

  it('throws for a name that was not created', () => {
    const plan = buildLabelPlan(input({ choice: choice({ newName: 'Soci', scope: 'all' }) }))
    expect(() => resolveLabelRefs(plan, {})).toThrow('Soci')
  })
})

describe('columnLabelValues', () => {
  it('lists the most common values with their state, eight at most', () => {
    const values = [
      ...Array(5).fill('Soci'),
      ...Array(3).fill('Amics'),
      ...Array(2).fill('Vells'),
      'Nous',
      'Nous',
      'Nous',
      'Ara',
      'Ara',
      'Ara',
      'Ara',
      'Ara',
    ]
    const result = columnLabelValues([label('l1', 'Soci')], 3, values, null)
    expect(result.map((item) => item.value)).toEqual(['Soci', 'Ara', 'Amics', 'Nous', 'Vells'])
    expect(result.map((item) => item.state)).toEqual(['existing', 'new', 'new', 'no_room', 'no_room'])
    expect(result[0]).toMatchObject({ members: 5, existing: 'Soci' })
  })

  it('marks an invalid value instead of offering it as a new label', () => {
    const result = columnLabelValues([], 10, ['x'.repeat(29), 'x'.repeat(29)], null)
    expect(result).toEqual([expect.objectContaining({ state: 'invalid', members: 2, error: 'too_long' })])
  })

  it('gives the box new name its slot before the column values', () => {
    const result = columnLabelValues([label('l1', 'Soci')], 3, ['Amics', 'Vells'], 'Nous')
    expect(result.map((item) => item.state)).toEqual(['new', 'no_room'])
  })
})
