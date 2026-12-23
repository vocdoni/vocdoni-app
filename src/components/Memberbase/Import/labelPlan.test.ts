import type { MemberCheckRow, MemberCheckStatus } from '~queries/member-imports'
import type { MemberLabel } from '~src/queries/labels'
import {
  buildLabelPlan,
  columnLabelValues,
  labelChoiceError,
  type LabelChoice,
  type LabelPlanInput,
  resolveLabelRefs,
} from './labelPlan'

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

// Every row of the file is sent unless the test says otherwise
const allRows = (count: number) => Array.from({ length: count }, (_, row) => row)

const input = (overrides: Partial<LabelPlanInput> = {}): LabelPlanInput => ({
  labels: [],
  max: 10,
  rows: [],
  verdicts: [],
  choice: choice(),
  ...overrides,
})

describe('buildLabelPlan scope', () => {
  const verdicts = [verdict('new'), verdict('changed', { memberId: 'm1' }), verdict('new')]

  it('puts the box labels on the new rows only, with scope new', () => {
    const plan = buildLabelPlan(
      input({ labels: [label('l1', 'Board')], rows: allRows(3), verdicts, choice: choice({ labelIds: ['l1'] }) })
    )
    expect(plan.scope).toBe('new')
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
        rows: allRows(3),
        verdicts,
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.labels).toEqual([{ id: 'l1' }])
    expect(plan.rows).toEqual([])
    // The changed member has Board already, as its verdict sends no newLabels
    expect(plan.reached).toBe(3)
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 2 }])
  })

  it('uses scope all when no sent member is new, and scope new when every one is', () => {
    const none = buildLabelPlan(
      input({
        rows: allRows(1),
        verdicts: [verdict('changed', { memberId: 'm1' })],
        choice: choice({ newName: 'Soci' }),
      })
    )
    expect(none.scope).toBe('all')
    expect(none.labels).toEqual([{ name: 'Soci' }])

    const every = buildLabelPlan(
      input({
        rows: allRows(2),
        verdicts: [verdict('new'), verdict('new')],
        choice: choice({ scope: 'all', newName: 'Soci' }),
      })
    )
    expect(every.scope).toBe('new')
    expect(every.labels).toEqual([])
  })

  it('counts only the rows the import sends, and leaves out queued rows', () => {
    const plan = buildLabelPlan(
      input({
        rows: [0, 2],
        verdicts: [verdict('new'), verdict('new'), verdict('review', { reason: 'nameMatch' })],
        choice: choice({ newName: 'Soci', scope: 'all' }),
      })
    )
    expect(plan.members).toEqual({ total: 1, new: 1 })
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 1 }])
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

describe('labelChoiceError', () => {
  it('refuses a new name equal to an existing label, and an empty one', () => {
    const labels = [label('l1', 'Board')]
    expect(labelChoiceError(choice({ newName: 'board' }), labels)).toBe('duplicate')
    expect(labelChoiceError(choice({ newName: '' }), labels)).toBe('required')
    expect(labelChoiceError(choice(), labels)).toBeNull()
  })
})

describe('buildLabelPlan column values', () => {
  it('gives each row the picked values, and dedupes names that differ in case', () => {
    const plan = buildLabelPlan(
      input({
        rows: allRows(4),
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
        rows: allRows(1),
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
        rows: allRows(2),
        choice: choice({ newName: 'Soci', scope: 'all' }),
        column: { values: ['Soci', 'Amics'], picked: ['Soci'] },
      })
    )
    expect(plan.create).toEqual(['Soci'])
    expect(plan.rows).toEqual([{ row: 0, labels: [{ name: 'Soci' }] }])
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 2 }])
  })

  it('sends a queued row with its column label but does not count it', () => {
    const plan = buildLabelPlan(
      input({
        rows: allRows(2),
        column: { values: ['Soci', 'Soci'], picked: ['Soci'] },
        verdicts: [verdict('new'), verdict('review', { reason: 'nameMatch' })],
      })
    )
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 1 }])
    expect(plan.rows).toEqual([
      { row: 0, labels: [{ name: 'Soci' }] },
      { row: 1, labels: [{ name: 'Soci' }] },
    ])
    expect(plan.members).toEqual({ total: 1, new: 1 })
  })
})

describe('buildLabelPlan freeForBox', () => {
  it('takes the labels the column creates off the free ones, but not the box name it shares', () => {
    const column = { values: ['Soci', 'Amics'], picked: ['Soci', 'Amics'] }
    const rows = allRows(2)
    const verdicts = [verdict('new'), verdict('new')]
    const box = buildLabelPlan(input({ max: 5, rows, verdicts, column, choice: choice({ newName: 'Soci' }) }))
    expect(box.free).toBe(5)
    expect(box.freeForBox).toBe(4)

    const none = buildLabelPlan(input({ max: 5, rows, verdicts, column }))
    expect(none.freeForBox).toBe(3)
  })
})

describe('buildLabelPlan counts', () => {
  it('counts an existing label only where the check says the member gets it new', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rows: allRows(2),
        verdicts: [
          verdict('changed', { memberId: 'm1', newLabels: ['l1'] }),
          verdict('unchanged', { memberId: 'm2', newLabels: [] }),
        ],
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 1 }])
  })

  it('counts nothing for a matched member whose check sends no newLabels: it has them all', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rows: allRows(1),
        verdicts: [verdict('unchanged', { memberId: 'm1' })],
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 0 }])
  })

  it('counts every targeted row when the row has no verdict yet', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board')],
        rows: allRows(2),
        verdicts: [],
        choice: choice({ labelIds: ['l1'], scope: 'all' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { id: 'l1' }, members: 2 }])
  })

  it('counts a label that will be created for every targeted row', () => {
    const plan = buildLabelPlan(
      input({
        rows: allRows(2),
        verdicts: [verdict('new'), verdict('changed', { memberId: 'm1' })],
        choice: choice({ newName: 'Soci' }),
      })
    )
    expect(plan.counts).toEqual([{ label: { name: 'Soci' }, members: 1 }])
    expect(plan.chosenCounts).toEqual([{ label: { name: 'Soci' }, members: 1 }])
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
        rows: allRows(2),
        column: { values: ['Soci', 'Board'], picked: ['Soci', 'Board'] },
        verdicts: [verdict('new'), verdict('changed', { memberId: 'm1', newLabels: ['l1'] })],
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
  it('resolves two thousand distinct values quickly', () => {
    const values = Array.from({ length: 2000 }, (_, index) => `Valor ${index}`)
    const started = performance.now()
    const result = columnLabelValues([], 10, values, null, [])
    expect(performance.now() - started).toBeLessThan(500)
    expect(result.more).toBe(2000 - 8)
  })

  it('lists the eight most common values, and counts the rest', () => {
    const values = Array.from({ length: 10 }, (_, index) => `Valor ${index}`)
    const result = columnLabelValues([], 10, values, null, [])
    expect(result.values).toHaveLength(8)
    expect(result.more).toBe(2)
  })

  it('marks the existing labels, and gives every new value room while slots are free', () => {
    const values = ['Soci', 'Soci', 'Soci', 'Soci', 'Soci', 'Ara', 'Ara', 'Ara', 'Amics', 'Amics', 'Amics', 'Nous']
    const result = columnLabelValues([label('l1', 'Soci')], 3, values, null, [])
    expect(result.values.map((item) => item.value)).toEqual(['Soci', 'Ara', 'Amics', 'Nous'])
    expect(result.values.map((item) => item.state)).toEqual(['existing', 'new', 'new', 'new'])
    expect(result.values[0]).toMatchObject({ members: 5, existing: 'Soci' })
    expect(result.remaining).toBe(2)
  })

  it('takes the room away as values are ticked, so a value with no room cannot be picked', () => {
    const values = ['Ara', 'Ara', 'Amics', 'Nous']
    const free = columnLabelValues([label('l1', 'Soci')], 3, values, null, ['Ara'])
    expect(free.remaining).toBe(1)
    expect(free.values.map((item) => item.state)).toEqual(['new', 'new', 'new'])

    const full = columnLabelValues([label('l1', 'Soci')], 3, values, null, ['Ara', 'Amics'])
    expect(full.remaining).toBe(0)
    expect(full.values.map((item) => item.state)).toEqual(['new', 'new', 'no_room'])
  })

  it('keeps a ticked value tickable even when the box name leaves no room', () => {
    const result = columnLabelValues([label('l1', 'Soci')], 2, ['Amics', 'Vells'], 'Nous', ['Amics'])
    expect(result.remaining).toBe(0)
    expect(result.values.map((item) => item.state)).toEqual(['new', 'no_room'])
  })

  it('marks an invalid value instead of offering it as a new label', () => {
    const result = columnLabelValues([], 10, ['x'.repeat(29), 'x'.repeat(29)], null, [])
    expect(result.values).toEqual([expect.objectContaining({ state: 'invalid', members: 2, error: 'too_long' })])
  })
})

describe('labels cells with several values', () => {
  it('splits a cell on commas and semicolons, and counts each value once per member', () => {
    const result = columnLabelValues([], 10, ['Board, Volunteers', 'Volunteers; Board', 'Board, Board'], null, [])
    expect(result.values.map(({ value, members }) => ({ value, members }))).toEqual([
      { value: 'Board', members: 3 },
      { value: 'Volunteers', members: 2 },
    ])
  })

  it('gives a row each picked value of its cell', () => {
    const plan = buildLabelPlan(
      input({
        rows: allRows(2),
        column: { values: ['Board, Volunteers', 'Volunteers; Board'], picked: ['Board', 'Volunteers'] },
        verdicts: [verdict('new'), verdict('new')],
      })
    )
    expect(plan.create).toEqual(['Board', 'Volunteers'])
    expect(plan.rows).toEqual([
      {
        row: 0,
        labels: [{ name: 'Board' }, { name: 'Volunteers' }],
      },
      {
        row: 1,
        labels: [{ name: 'Volunteers' }, { name: 'Board' }],
      },
    ])
    expect(plan.counts).toEqual([
      { label: { name: 'Board' }, members: 2 },
      { label: { name: 'Volunteers' }, members: 2 },
    ])
  })

  it('keeps a cell whole when it is an existing label', () => {
    const plan = buildLabelPlan(
      input({
        labels: [label('l1', 'Board, Volunteers')],
        rows: allRows(1),
        column: { values: ['Board, Volunteers'], picked: ['Board, Volunteers'] },
        verdicts: [verdict('new')],
      })
    )
    expect(plan.create).toEqual([])
    expect(plan.rows).toEqual([{ row: 0, labels: [{ id: 'l1' }] }])
  })

  it('keeps an existing label with a comma whole inside a cell split on semicolons', () => {
    const result = columnLabelValues([label('l1', 'Board, Youth')], 10, ['Board, Youth; Seniors'], null, [])
    expect(result.values.map((item) => item.value)).toEqual(['Board, Youth', 'Seniors'])
    expect(result.values.map((item) => item.state)).toEqual(['existing', 'new'])
  })

  it('creates a picked value only when a sent row carries it', () => {
    const plan = buildLabelPlan(
      input({
        rows: [0],
        column: { values: ['Soci', 'Amics'], picked: ['Amics', 'Soci'] },
        verdicts: [verdict('new')],
      })
    )
    expect(plan.create).toEqual(['Soci'])
    expect(plan.rows).toEqual([{ row: 0, labels: [{ name: 'Soci' }] }])
  })

  it('reads a queued row’s multi-value cell, and creates a picked value only a queued row carries', () => {
    const plan = buildLabelPlan(
      input({
        rows: allRows(2),
        column: { values: ['Board; Amics', 'Volunteers'], picked: ['Amics', 'Volunteers'] },
        verdicts: [verdict('review', { reason: 'nameMatch' }), verdict('new')],
      })
    )
    expect(plan.create).toEqual(['Amics', 'Volunteers'])
    expect(plan.rows).toEqual([
      { row: 0, labels: [{ name: 'Amics' }] },
      { row: 1, labels: [{ name: 'Volunteers' }] },
    ])
    expect(plan.counts).toEqual([{ label: { name: 'Volunteers' }, members: 1 }])
  })

  it('ignores separators and empty parts in a cell', () => {
    expect(columnLabelValues([], 10, [',;', 'Board,,', ' ; Board ;'], null, []).values).toEqual([
      expect.objectContaining({ value: 'Board', members: 2, state: 'new' }),
    ])
  })

  it('counts duplicates that differ only in case or accent once per cell', () => {
    const result = columnLabelValues([], 10, ['Board, board', 'Board', 'Café; cafe'], null, [])
    expect(result.values.map(({ value, members }) => ({ value, members }))).toEqual([
      { value: 'Board', members: 2 },
      { value: 'Café', members: 1 },
    ])
  })
})
