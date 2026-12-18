import type { MemberCheckRow, MemberCheckStatus } from '~queries/member-imports'
import { buildCheckPlan, type Resolution } from './checkPlan'
import { detectIssues, type MemberRecord } from './detectIssues'

const verdict = (status: MemberCheckStatus, extra: Partial<MemberCheckRow> = {}): MemberCheckRow => ({
  status,
  ...extra,
})

const plan = (
  records: MemberRecord[],
  verdicts: MemberCheckRow[],
  resolutions: Record<number, Resolution> = {},
  memberTotal = 0
) => buildCheckPlan({ report: detectIssues(records), verdicts, resolutions, memberTotal })

describe('buildCheckPlan groups', () => {
  it('puts each verdict in its group, and sends the matched members with their id', () => {
    const result = plan(
      [{ name: 'Anna' }, { name: 'Pere' }, { name: 'Lluís' }],
      [verdict('new'), verdict('changed', { memberId: 'm1' }), verdict('unchanged', { memberId: 'm2' })]
    )
    expect(result.groups.new.map((row) => row.row)).toEqual([0])
    expect(result.groups.changed.map((row) => row.row)).toEqual([1])
    expect(result.groups.unchanged.map((row) => row.row)).toEqual([2])
    expect(result.groups.review).toEqual([])
    expect(result.send).toEqual([
      { row: 0, id: undefined },
      { row: 1, id: 'm1' },
      { row: 2, id: 'm2' },
    ])
    expect(result.leftOut).toEqual([])
  })

  it('sends a row the server queues as it is, without an id, and lists it as queued', () => {
    const result = plan([{ name: 'Anna' }], [verdict('review', { memberId: 'm1', reason: 'nameMatch' })])
    expect(result.groups.review).toEqual([
      {
        kind: 'queued',
        row: 0,
        verdict: verdict('review', { memberId: 'm1', reason: 'nameMatch' }),
        reason: 'nameMatch',
      },
    ])
    expect(result.send).toEqual([{ row: 0 }])
    expect(result.counts.queued).toBe(1)
    expect(result.counts.fix).toBe(0)
  })

  it('keeps a row with a client problem in review, unanswered and not sent', () => {
    const result = plan([{ name: 'Anna', email: 'anna@x' }], [verdict('new')])
    expect(result.groups.review).toEqual([
      { kind: 'fix', row: 0, verdict: verdict('new'), problems: ['invalid_email'], resolution: undefined },
    ])
    expect(result.groups.new).toEqual([])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'unanswered' }])
  })

  it('turns a server-blanked value into a problem, even when the client sees no problem', () => {
    const result = plan([{ name: 'Anna', birthDate: '1987-02-31' }], [verdict('new', { invalid: ['birthDate'] })])
    expect(result.groups.review[0]).toMatchObject({ kind: 'fix', problems: ['invalid_birth_date'] })
    expect(result.send).toEqual([])
  })
})

describe('buildCheckPlan resolutions', () => {
  it('imports a row without its wrong email, phone or date', () => {
    const records = [{ name: 'Anna', email: 'anna@x', phone: '12', birthDate: '1987-02-31' }]
    const verdicts = [verdict('changed', { memberId: 'm1', invalid: ['email', 'birthDate'] })]
    const result = plan(records, verdicts, { 0: 'without' })
    expect(result.groups.changed).toEqual([{ row: 0, verdict: verdicts[0] }])
    expect(result.groups.review).toEqual([])
    expect(result.send).toEqual([{ row: 0, id: 'm1' }])
  })

  it('does not import without a problem that is not a contact or a date', () => {
    const result = plan([{ surname: 'Vila', password: 'abc' }], [verdict('new')], { 0: 'without' })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', problems: ['invalid_password'], resolution: undefined }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'unanswered' }])
  })

  it('leaves a fix row out', () => {
    const result = plan([{ name: 'Anna', email: 'anna@x' }], [verdict('new')], { 0: 'out' })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', resolution: 'out' }])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('leaves a queued row out, and sends it when it is not', () => {
    const records = [{ name: 'Anna' }, { name: 'Pere' }]
    const verdicts = [verdict('review', { reason: 'nameMatch' }), verdict('review', { reason: 'nameMismatch' })]
    const result = plan(records, verdicts, { 0: 'out' })
    expect(result.groups.review).toEqual([
      { kind: 'queued', row: 0, verdict: verdicts[0], reason: 'nameMatch', resolution: 'out' },
      { kind: 'queued', row: 1, verdict: verdicts[1], reason: 'nameMismatch' },
    ])
    expect(result.send).toEqual([{ row: 1 }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('ignores an answer on a row with no problem and no review', () => {
    const result = plan([{ name: 'Anna' }], [verdict('new')], { 0: 'out' })
    expect(result.send).toEqual([{ row: 0, id: undefined }])
    expect(result.leftOut).toEqual([])
  })
})

describe('buildCheckPlan duplicates in the file', () => {
  const records = [
    { name: 'Eva', email: 'eva@x.org' },
    { name: 'Eva Puig', email: 'eva@x.org' },
  ]
  const verdicts = [verdict('new'), verdict('new')]

  it('leaves both rows unanswered until one is kept', () => {
    const result = plan(records, verdicts)
    expect(result.groups.review.map((row) => [row.row, row.kind])).toEqual([
      [0, 'fix'],
      [1, 'fix'],
    ])
    expect(result.groups.review[0]).toMatchObject({ problems: ['duplicate_in_file'], resolution: undefined })
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([
      { row: 0, reason: 'unanswered' },
      { row: 1, reason: 'unanswered' },
    ])
  })

  it('imports the row kept and leaves the others out', () => {
    const result = plan(records, verdicts, { 1: 'keep' })
    expect(result.groups.new).toEqual([{ row: 1, verdict: verdicts[1] }])
    expect(result.groups.review).toMatchObject([{ kind: 'fix', row: 0, resolution: 'out' }])
    expect(result.send).toEqual([{ row: 1, id: undefined }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('leaves every row out when all of them are left out', () => {
    const result = plan(records, verdicts, { 0: 'out', 1: 'out' })
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([
      { row: 0, reason: 'out' },
      { row: 1, reason: 'out' },
    ])
  })
})

describe('buildCheckPlan after a fix', () => {
  it('moves a fixed row to the group its new verdict gives', () => {
    const before = [{ name: 'Anna', email: 'anna@x' }]
    expect(plan(before, [verdict('changed', { memberId: 'm1' })]).groups.review).toHaveLength(1)

    const after = [{ name: 'Anna', email: 'anna@x.org' }]
    const result = plan(after, [verdict('changed', { memberId: 'm1' })])
    expect(result.groups.changed).toEqual([{ row: 0, verdict: verdict('changed', { memberId: 'm1' }) }])
    expect(result.groups.review).toEqual([])
    expect(result.send).toEqual([{ row: 0, id: 'm1' }])
  })

  it('turns a fixed row that the server now queues into a queued row', () => {
    const result = plan([{ name: 'Anna', email: 'anna@x.org' }], [verdict('review', { reason: 'nameMatch' })])
    expect(result.groups.review).toMatchObject([{ kind: 'queued', reason: 'nameMatch' }])
    expect(result.send).toEqual([{ row: 0 }])
  })
})

describe('buildCheckPlan counts and the submit button', () => {
  it('counts each group, the rows left out and the members the file does not name', () => {
    const records = [
      { name: 'Anna' },
      { name: 'Pere' },
      { name: 'Lluís' },
      { name: 'Marta', email: 'marta@x' },
      { name: 'Joan' },
      { email: 'vila@x.org' },
    ]
    const verdicts = [
      verdict('new'),
      verdict('changed', { memberId: 'm1' }),
      verdict('unchanged', { memberId: 'm2' }),
      verdict('new'),
      verdict('review', { reason: 'multipleMatches', memberId: 'm3' }),
      verdict('new'),
    ]
    const result = plan(records, verdicts, {}, 10)
    expect(result.counts).toEqual({
      total: 6,
      new: 1,
      changed: 1,
      unchanged: 1,
      review: 3,
      fix: 2,
      queued: 1,
      leftOut: 2,
    })
    expect(result.send.map((row) => row.row)).toEqual([0, 1, 2, 4])
    expect(result.submit).toEqual({ add: 1, update: 1 })
    // m1, m2 and m3 are in the file: 10 - 3
    expect(result.notInFile).toBe(7)
  })

  it('never reports a negative number of members left out of the file', () => {
    const result = plan([{ name: 'Anna' }], [verdict('changed', { memberId: 'm1' })], {}, 0)
    expect(result.notInFile).toBe(0)
  })
})
