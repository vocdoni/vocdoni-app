import type { MemberCheckRow, MemberCheckStatus } from '~queries/member-imports'
import { type CheckAnswers, buildCheckPlan, unsentRows } from './checkPlan'
import { detectIssues, type MemberRecord } from './detectIssues'

const verdict = (status: MemberCheckStatus, extra: Partial<MemberCheckRow> = {}): MemberCheckRow => ({
  status,
  ...extra,
})

// A field the file would change: a changed verdict has one, or it is unchanged
const CHANGE = { field: 'name', from: 'Ana' }

const noAnswers = (): CheckAnswers => ({ keeps: {}, without: {}, out: new Set() })

const plan = (
  records: MemberRecord[],
  verdicts: MemberCheckRow[],
  answers: Partial<CheckAnswers> = {},
  memberTotal = 0
) => buildCheckPlan({ report: detectIssues(records), verdicts, answers: { ...noAnswers(), ...answers }, memberTotal })

const groupIdOf = (records: MemberRecord[]) => detectIssues(records).duplicates[0].id

describe('buildCheckPlan groups', () => {
  it('puts each verdict in its group, and sends the matched members without their id', () => {
    const result = plan(
      [{ name: 'Anna' }, { name: 'Pere' }, { name: 'Lluís' }],
      [
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [CHANGE] }),
        verdict('unchanged', { memberId: 'm2' }),
      ]
    )
    expect(result.groups.new.map((row) => row.row)).toEqual([0])
    expect(result.groups.changed.map((row) => row.row)).toEqual([1])
    expect(result.groups.unchanged.map((row) => row.row)).toEqual([2])
    expect(result.groups.review).toEqual([])
    expect(result.send).toEqual([{ row: 0 }, { row: 1 }, { row: 2 }])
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
        out: false,
      },
    ])
    expect(result.send).toEqual([{ row: 0 }])
    expect(result.counts.queued).toBe(1)
    expect(result.counts.fix).toBe(0)
  })

  it('keeps a row with a client problem in review, unanswered and not sent', () => {
    const result = plan([{ name: 'Anna', email: 'anna@x' }], [verdict('new')])
    expect(result.groups.review).toEqual([
      { kind: 'fix', row: 0, verdict: verdict('new'), problems: ['invalid_email'], out: false },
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

  it('keeps a fix row in review while its server status is review, and queues it once the fix clears the problem', () => {
    const records = [{ name: 'Anna', email: 'anna@x' }]
    const open = plan(records, [verdict('review', { reason: 'nameMatch' })])
    expect(open.groups.review).toMatchObject([{ kind: 'fix', problems: ['invalid_email'], out: false }])
    expect(open.send).toEqual([])

    const fixed = plan([{ name: 'Anna', email: 'anna@x.org' }], [verdict('review', { reason: 'nameMatch' })])
    expect(fixed.groups.review).toEqual([
      { kind: 'queued', row: 0, verdict: verdict('review', { reason: 'nameMatch' }), reason: 'nameMatch', out: false },
    ])
    expect(fixed.send).toEqual([{ row: 0 }])
  })
})

describe('buildCheckPlan resolutions', () => {
  it('imports a row without its wrong email, phone or date, and says which values to drop', () => {
    const records = [{ name: 'Anna', email: 'anna@x', phone: '12', birthDate: '1987-02-31' }]
    const verdicts = [verdict('changed', { memberId: 'm1', invalid: ['email', 'birthDate'], changes: [CHANGE] })]
    const result = plan(records, verdicts, { without: { 0: ['email', 'phone', 'birthDate'] } })
    expect(result.groups.changed).toEqual([{ row: 0, verdict: verdicts[0] }])
    expect(result.groups.review).toEqual([])
    expect(result.send).toEqual([{ row: 0, drop: ['email', 'phone', 'birthDate'] }])
  })

  it('leaves a row open when only one of its two bad fields is dropped', () => {
    const records = [{ name: 'Anna', email: 'anna@x', phone: '12' }]
    const result = plan(records, [verdict('new')], { without: { 0: ['email'] } })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', problems: ['invalid_phone'], out: false }])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'unanswered' }])
  })

  it('leaves a row open when the dropped field is not the one that is bad', () => {
    const records = [{ name: 'Anna', email: 'anna@x' }]
    const verdicts = [verdict('new', { invalid: ['birthDate'] })]
    const result = plan(records, verdicts, { without: { 0: ['email'] } })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', problems: ['invalid_birth_date'] }])
    expect(result.send).toEqual([])
  })

  it('does not import without a problem that is not a contact or a date', () => {
    const result = plan([{ surname: 'Vila', password: 'abc' }], [verdict('new')], { without: { 0: ['email'] } })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', problems: ['invalid_password'], out: false }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'unanswered' }])
  })

  it('leaves a fix row out', () => {
    const result = plan([{ name: 'Anna', email: 'anna@x' }], [verdict('new')], { out: new Set([0]) })
    expect(result.groups.review).toMatchObject([{ kind: 'fix', out: true }])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('leaves a queued row out, and sends it when it is not', () => {
    const records = [{ name: 'Anna' }, { name: 'Pere' }]
    const verdicts = [verdict('review', { reason: 'nameMatch' }), verdict('review', { reason: 'nameMismatch' })]
    const result = plan(records, verdicts, { out: new Set([0]) })
    expect(result.groups.review).toEqual([
      { kind: 'queued', row: 0, verdict: verdicts[0], reason: 'nameMatch', out: true },
      { kind: 'queued', row: 1, verdict: verdicts[1], reason: 'nameMismatch', out: false },
    ])
    expect(result.send).toEqual([{ row: 1 }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('out + verdict new stays out', () => {
    const result = plan([{ name: 'Anna' }], [verdict('new')], { out: new Set([0]) })
    expect(result.groups.new).toEqual([])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
    expect(
      unsentRows(detectIssues([{ name: 'Anna' }]), [verdict('new')], { ...noAnswers(), out: new Set([0]) })
    ).toEqual(new Set([0]))
  })

  it('left out, no verdict yet: left out, not pending', () => {
    const result = plan([{ name: 'Anna' }], [], { out: new Set([0]) })
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
    expect(result.counts.pending).toBe(0)
  })

  it.each(['changed', 'unchanged'] as const)('out + verdict %s stays out', (status) => {
    const verdicts = [verdict(status, { memberId: 'm1', changes: status === 'changed' ? [CHANGE] : undefined })]
    const result = plan([{ name: 'Anna' }], verdicts, { out: new Set([0]) })
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })
})

describe('buildCheckPlan duplicates in the file', () => {
  const records = [
    { name: 'Eva', email: 'eva@x.org' },
    { name: 'Eva', email: 'eva@x.org' },
  ]
  const verdicts = [verdict('new'), verdict('new')]
  const id = groupIdOf(records)

  it('leaves both rows unanswered until one is kept', () => {
    const result = plan(records, verdicts)
    expect(result.groups.review).toEqual([
      { kind: 'fix', row: 0, verdict: verdicts[0], problems: ['duplicate_in_file'], out: false },
      { kind: 'fix', row: 1, verdict: verdicts[1], problems: ['duplicate_in_file'], out: false },
    ])
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([
      { row: 0, reason: 'unanswered' },
      { row: 1, reason: 'unanswered' },
    ])
  })

  it('imports the row kept and leaves the others out', () => {
    const result = plan(records, verdicts, { keeps: { [id]: 1 } })
    expect(result.groups.new).toEqual([{ row: 1, verdict: verdicts[1] }])
    expect(result.groups.review).toMatchObject([{ kind: 'fix', row: 0, out: true }])
    expect(result.send).toEqual([{ row: 1 }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('keeps a left-out duplicate as a card with no verdict, and does not wait for one', () => {
    const records = [
      { name: 'Bo', surname: 'Dup', memberNumber: '7' },
      { name: 'Bo', surname: 'Twin', memberNumber: '7' },
    ]
    // Only the kept row is checked: the other one is not sent to the check, so the server cannot judge them together
    const result = plan(records, [verdict('new')], { keeps: { [groupIdOf(records)]: 0 } })
    expect(result.counts.pending).toBe(0)
    expect(result.groups.review).toMatchObject([{ kind: 'fix', row: 1, problems: ['duplicate_in_file'], out: true }])
    expect(result.send).toEqual([{ row: 0 }])
    expect(result.leftOut).toEqual([{ row: 1, reason: 'out' }])
  })

  it('leaves every row out when all of them are left out', () => {
    const result = plan(records, verdicts, { out: new Set([0, 1]) })
    expect(result.send).toEqual([])
    expect(result.leftOut).toEqual([
      { row: 0, reason: 'out' },
      { row: 1, reason: 'out' },
    ])
  })

  it('treats the only row not left out as kept when the others are out', () => {
    const result = plan(records, verdicts, { out: new Set([0]) })
    expect(result.groups.new).toEqual([{ row: 1, verdict: verdicts[1] }])
    expect(result.send).toEqual([{ row: 1 }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('keeps the other row when the kept row is also left out', () => {
    const result = plan(records, verdicts, { keeps: { [id]: 0 }, out: new Set([0]) })
    expect(result.groups.new).toEqual([{ row: 1, verdict: verdicts[1] }])
    expect(result.send).toEqual([{ row: 1 }])
    expect(result.leftOut).toEqual([{ row: 0, reason: 'out' }])
  })

  it('keeps a duplicate with a data problem open until both answers are given', () => {
    const withPhone = [
      { name: 'Eva', email: 'eva@x.org', phone: '12' },
      { name: 'Eva', email: 'eva@x.org' },
    ]
    const kept = plan(withPhone, verdicts, { keeps: { [id]: 0 } })
    expect(kept.groups.review).toEqual([
      { kind: 'fix', row: 0, verdict: verdicts[0], problems: ['invalid_phone'], out: false },
      { kind: 'fix', row: 1, verdict: verdicts[1], problems: ['duplicate_in_file'], out: true },
    ])
    expect(kept.send).toEqual([])

    const both = plan(withPhone, verdicts, { keeps: { [id]: 0 }, without: { 0: ['phone'] } })
    expect(both.groups.new).toEqual([{ row: 0, verdict: verdicts[0] }])
    expect(both.send).toEqual([{ row: 0, drop: ['phone'] }])
    expect(both.leftOut).toEqual([{ row: 1, reason: 'out' }])
  })

  it('imports rows sharing an invalid email without their email, and no duplicate is left open', () => {
    const invalid = [
      { name: 'Anna', email: '-' },
      { name: 'Pere', email: '-' },
      { name: 'Laia', email: '-' },
    ]
    const threeNew = [verdict('new'), verdict('new'), verdict('new')]
    const result = plan(invalid, threeNew, { without: { 0: ['email'], 1: ['email'], 2: ['email'] } })
    expect(result.send).toEqual([
      { row: 0, drop: ['email'] },
      { row: 1, drop: ['email'] },
      { row: 2, drop: ['email'] },
    ])
    expect(result.counts.unanswered).toBe(0)
    expect(result.groups.review).toEqual([])
  })
})

describe('buildCheckPlan pending rows', () => {
  it('counts a row without a verdict as pending, and neither sends nor lists it', () => {
    const records = [{ name: 'Anna' }, { name: 'Pere' }, { name: 'Lluís' }]
    const result = plan(records, [verdict('new')])
    expect(result.counts.pending).toBe(2)
    expect(result.counts.total).toBe(3)
    expect(result.send).toEqual([{ row: 0 }])
    expect(result.leftOut).toEqual([])
    expect(result.groups.review).toEqual([])
  })

  it('lists the values a pending row is imported without, though it is neither sent nor listed', () => {
    const result = plan([{ name: 'Anna', email: '-' }], [], { without: { 0: ['email'] } })
    expect(result.counts.pending).toBe(1)
    expect(result.send).toEqual([])
    expect(result.dropped).toEqual(new Map([[0, ['email']]]))
  })

  it('lists a row with an open problem as a fix card without a verdict, not as pending', () => {
    const result = plan([{ name: 'Anna', email: '-' }], [])
    expect(result.counts.pending).toBe(0)
    expect(result.groups.review).toEqual([
      { kind: 'fix', row: 0, verdict: undefined, problems: ['invalid_email'], out: false },
    ])
    expect(result.send).toEqual([])
  })
})

describe('unsentRows', () => {
  const unsent = (records: MemberRecord[], verdicts: MemberCheckRow[], answers: Partial<CheckAnswers> = {}) =>
    unsentRows(detectIssues(records), verdicts, { ...noAnswers(), ...answers })

  it('holds a row with an open client problem, which the check does not send', () => {
    const records = [{ name: 'Anna', email: '-' }, { name: 'Pere' }]
    expect(unsent(records, [verdict('new'), verdict('new')])).toEqual(new Set([0]))
  })

  it('holds a row the server finds invalid', () => {
    expect(unsent([{ name: 'Anna' }], [verdict('new', { invalid: ['email'] })])).toEqual(new Set([0]))
  })

  it('holds a row left out once it has a verdict, but not before', () => {
    const records = [{ name: 'Anna' }, { name: 'Pere' }]
    expect(unsent(records, [verdict('new'), verdict('new')], { out: new Set([0]) })).toEqual(new Set([0]))
    expect(unsent(records, [], { out: new Set([0]) })).toEqual(new Set())
  })

  it('holds the copy of a duplicate that is not kept', () => {
    const records = [
      { name: 'Bo', surname: 'Dup', memberNumber: '7' },
      { name: 'Bo', surname: 'Twin', memberNumber: '7' },
    ]
    expect(unsent(records, [verdict('new')], { keeps: { [groupIdOf(records)]: 0 } })).toEqual(new Set([1]))
  })

  it('does not hold a row whose bad value is dropped', () => {
    expect(unsent([{ name: 'Anna', email: '-' }], [verdict('new')], { without: { 0: ['email'] } })).toEqual(new Set())
  })
})

describe('buildCheckPlan changed without changes', () => {
  it('counts a changed row with only new labels as unchanged, so the submit does not update it', () => {
    const result = plan([{ name: 'Anna' }], [{ status: 'changed', memberId: 'm1', newLabels: ['l1'] }])
    expect(result.groups.changed).toEqual([])
    expect(result.groups.unchanged).toEqual([
      { row: 0, verdict: { status: 'changed', memberId: 'm1', newLabels: ['l1'] } },
    ])
    expect(result.submit).toEqual({ add: 0, update: 0 })
    expect(result.send).toEqual([{ row: 0 }])
  })

  it('counts a changed row with an empty changes list as unchanged', () => {
    const result = plan([{ name: 'Anna' }], [verdict('changed', { memberId: 'm1', changes: [] })])
    expect(result.groups.changed).toEqual([])
    expect(result.counts.unchanged).toBe(1)
  })
})

describe('buildCheckPlan after a fix', () => {
  it('moves a fixed row to the group its new verdict gives', () => {
    const before = [{ name: 'Anna', email: 'anna@x' }]
    expect(plan(before, [verdict('changed', { memberId: 'm1', changes: [CHANGE] })]).groups.review).toHaveLength(1)

    const after = [{ name: 'Anna', email: 'anna@x.org' }]
    const result = plan(after, [verdict('changed', { memberId: 'm1', changes: [CHANGE] })])
    expect(result.groups.changed).toEqual([
      { row: 0, verdict: verdict('changed', { memberId: 'm1', changes: [CHANGE] }) },
    ])
    expect(result.groups.review).toEqual([])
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
      verdict('changed', { memberId: 'm1', changes: [CHANGE] }),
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
      unanswered: 2,
      leftOut: 2,
      pending: 0,
    })
    expect(result.send).toEqual([{ row: 0 }, { row: 1 }, { row: 2 }, { row: 4 }])
    expect(result.submit).toEqual({ add: 1, update: 1 })
    // m1, m2 and m3 are in the file: 10 - 3
    expect(result.notInFile).toBe(7)
  })

  it('never reports a negative number of members left out of the file', () => {
    const result = plan([{ name: 'Anna' }], [verdict('changed', { memberId: 'm1', changes: [CHANGE] })], {}, 0)
    expect(result.notInFile).toBe(0)
  })
})
