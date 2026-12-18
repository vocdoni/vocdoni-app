import type { Table } from '~components/Spreadsheet/readTable'
import type { ColumnTarget } from './autoMatch'
import { buildMembersPayload, extraKeys, sanitiseExtraKey, sendMembers, toRecords, withoutPasswords } from './payload'

const header = ['Nom', 'Correu', 'Mòbil', 'Naixement', 'Quota 2026', 'Obs.', 'Ignored']
const rows = [
  ['Anna', 'anna@x.org', '612 345 678', '31/12/1990', 'Sí', 'x'.repeat(600), 'a'],
  ['Pere', 'pere@', '12', '1985-02-01', '', '', 'b'],
]
const table: Table = {
  fileName: 'socis.csv',
  header,
  rows,
  rowNumbers: [3, 4],
  headerRowNumber: 2,
  autoHeaderRowNumber: 2,
  grid: [['Socis 2026'], header, ...rows],
  gridFirstRowNumber: 1,
  fixes: [],
}
const targets: ColumnTarget[] = ['name', 'email', 'phone', 'birthDate', 'extra', 'extra', 'skip']

describe('sanitiseExtraKey', () => {
  it('drops dots, leading dollars and control characters, and caps the length', () => {
    expect(sanitiseExtraKey('  $$Núm. compte\u0007 ', 'x')).toBe('Núm compte')
    expect(sanitiseExtraKey('$.', 'column_3')).toBe('column_3')
    expect(sanitiseExtraKey('a'.repeat(80), 'x')).toHaveLength(64)
  })

  it('keeps keys unique', () => {
    const keys = extraKeys(['Quota.', 'Quota', 'Nom'], ['extra', 'extra', 'name'])
    expect([...keys.values()]).toEqual(['Quota', 'Quota (2)'])
  })
})

describe('toRecords', () => {
  it('maps matched columns and lays the review fixes on top', () => {
    expect(toRecords(table, targets, { 1: { email: 'pere@x.org' } })[1]).toEqual({
      name: 'Pere',
      email: 'pere@x.org',
      phone: '12',
      birthDate: '1985-02-01',
    })
  })
})

describe('full name and date order', () => {
  it('splits a full-name column into name and surname, in the order chosen', () => {
    const named: Table = { ...table, rows: [['Ferrer Sala, Anna', 'anna@x.org', '', '', '', '', '']] }
    const full: ColumnTarget[] = ['fullName', 'email', 'skip', 'skip', 'skip', 'skip', 'skip']
    expect(toRecords(named, full, {}, 'surname-first')[0]).toMatchObject({ name: 'Anna', surname: 'Ferrer Sala' })
    expect(toRecords(named, full)[0]).toMatchObject({ name: 'Ferrer Sala', surname: 'Anna' })
  })

  it('reads the birth dates in the order chosen', () => {
    const dated: Table = { ...table, rows: [['Anna', 'anna@x.org', '', '02/12/1990', '', '', '']] }
    const records = toRecords(dated, targets)
    const american = buildMembersPayload(dated, targets, records, [0], 'mdy')
    expect(american.members[0].birthDate).toBe('1990-02-12')
    expect(american.europeanDates).toBe(0)
    expect(buildMembersPayload(dated, targets, records, [0]).members[0].birthDate).toBe('1990-12-02')
  })
})

describe('buildMembersPayload', () => {
  it('sends matched fields, drops wrong values, fixes dates and keeps extras in other', () => {
    const records = toRecords(table, targets)
    const payload = buildMembersPayload(table, targets, records, [0, 1])

    expect(payload.members[0]).toEqual({
      name: 'Anna',
      email: 'anna@x.org',
      phone: '612345678',
      birthDate: '1990-12-31',
      other: { 'Quota 2026': 'Sí', Obs: 'x'.repeat(500) },
    })
    expect(payload.members[1]).toEqual({
      name: 'Pere',
      birthDate: '1985-02-01',
      other: { 'Quota 2026': '', Obs: '' },
    })
    expect(payload.europeanDates).toBe(1)
    expect(payload.sourceRows).toEqual([0, 1])
    // Pere's email and mobile are not valid: they are left out and reported, not sent
    expect(payload.dropped).toEqual([
      { row: 1, reason: 'email' },
      { row: 1, reason: 'phone' },
    ])
  })

  it('reports no drop for a contact that was left empty', () => {
    const plain: ColumnTarget[] = ['name', 'email', 'phone', 'skip', 'skip', 'skip', 'skip']
    const payload = buildMembersPayload(table, plain, toRecords(table, plain), [0])
    expect(payload.dropped).toEqual([])
  })

  it('sends no other when no column is kept', () => {
    const plain: ColumnTarget[] = ['name', 'email', 'skip', 'skip', 'skip', 'skip', 'skip']
    const payload = buildMembersPayload(table, plain, toRecords(table, plain), [0])
    expect(payload.members).toEqual([{ name: 'Anna', email: 'anna@x.org' }])
  })
})

describe('withoutPasswords', () => {
  it('takes the password out and keeps the other fields', () => {
    expect(withoutPasswords([{ name: 'Anna', password: 'hash' }])).toEqual([{ name: 'Anna' }])
  })
})

describe('sendMembers', () => {
  const members = [{ name: 'Anna', email: 'bad', birthDate: 'x' }, { name: 'Pere' }]

  it('sets the id of an updated row and takes its dropped values out', () => {
    const sends = [{ row: 0, id: 'm1', drop: ['email' as const, 'birthDate' as const] }, { row: 1 }]
    expect(sendMembers(members, sends)).toEqual([{ name: 'Anna', id: 'm1' }, { name: 'Pere' }])
  })
})
