import { detectIssues, findDuplicates, isValidPhone, rowIssues } from './detectIssues'

describe('rowIssues', () => {
  it('finds a bad email, a bad phone and no name', () => {
    expect(rowIssues({ name: 'Anna', email: 'anna@x', phone: '12' })).toEqual([
      { kind: 'invalid_email', field: 'email' },
      { kind: 'invalid_phone', field: 'phone' },
    ])
    expect(rowIssues({ email: 'anna@x.org' })).toEqual([{ kind: 'no_name', field: 'name' }])
    expect(rowIssues({ name: 'Anna', phone: '+34 612 345 678' })).toEqual([])
  })

  it('leaves a row with only names alone: a missing contact is not a problem', () => {
    expect(rowIssues({ surname: 'Vila' })).toEqual([])
    expect(detectIssues([{ name: 'Anna' }, { surname: 'Vila' }]).rows).toEqual([[], []])
  })

  it('flags a password that does not meet the requirements, but not a missing one', () => {
    expect(rowIssues({ name: 'Anna', email: 'anna@x.org', password: 'abc' })).toEqual([
      { kind: 'invalid_password', field: 'password' },
    ])
    expect(rowIssues({ name: 'Anna', email: 'anna@x.org', password: 's3cret' })).toEqual([])
    expect(rowIssues({ name: 'Anna', email: 'anna@x.org', password: '  ' })).toEqual([])
  })
})

describe('isValidPhone', () => {
  it('ignores spaces, dashes and dots', () => {
    expect(isValidPhone('612-34.56 78')).toBe(true)
    expect(isValidPhone('+34 612 345 678')).toBe(true)
    expect(isValidPhone('0034612345678')).toBe(false)
    expect(isValidPhone('1234')).toBe(false)
  })
})

describe('findDuplicates', () => {
  it('pairs rows sharing a member number, an email or a national ID', () => {
    const groups = findDuplicates([
      { memberNumber: '001', email: 'anna@x.org' },
      { memberNumber: '002', email: 'pere@x.org' },
      { memberNumber: '003', email: 'ANNA@x.org ' },
      { memberNumber: '002' },
      { nationalId: '1z' },
      { nationalId: '1Z' },
    ])

    expect(groups).toEqual([
      { id: '0:email', keys: ['email'], rows: [0, 2] },
      { id: '1:memberNumber', keys: ['memberNumber'], rows: [1, 3] },
      { id: '4:nationalId', keys: ['nationalId'], rows: [4, 5] },
    ])
  })

  it('joins rows linked through different keys into one group', () => {
    const groups = findDuplicates([
      { email: 'a@x.org' },
      { email: 'a@x.org', memberNumber: '7' },
      { memberNumber: '7' },
    ])
    expect(groups).toEqual([{ id: '0:memberNumber,email', keys: ['memberNumber', 'email'], rows: [0, 1, 2] }])
  })

  it('ignores empty values', () => {
    expect(findDuplicates([{ email: '' }, { email: ' ' }])).toEqual([])
  })

  it('does not pair rows sharing an invalid email, as it is never sent', () => {
    const groups = findDuplicates([
      { name: 'Anna', email: '-' },
      { name: 'Pere', email: '-' },
      { name: 'Laia', email: '-' },
    ])
    expect(groups).toEqual([])
  })

  it('still pairs rows sharing a valid email in a different case', () => {
    const groups = findDuplicates([
      { name: 'Anna', email: 'a@b.cat' },
      { name: 'Anna', email: 'A@B.cat' },
    ])
    expect(groups).toEqual([{ id: '0:email', keys: ['email'], rows: [0, 1] }])
  })

  it('does not pair family members sharing only an email', () => {
    const groups = findDuplicates([
      { name: 'Anna', surname: 'Puig', email: 'fam@x.org' },
      { name: 'Pere', surname: 'Puig', email: 'FAM@x.org' },
    ])
    expect(groups).toEqual([])
  })

  it('pairs rows sharing an email with the same name, ignoring accents and case', () => {
    const groups = findDuplicates([
      { name: 'José', surname: 'Puig', email: 'jp@x.org' },
      { name: 'jose', surname: 'PUIG', email: 'jp@x.org' },
    ])
    expect(groups).toEqual([{ id: '0:email', keys: ['email'], rows: [0, 1] }])
  })

  it('pairs rows sharing an email whose names differ only in inner spaces', () => {
    const groups = findDuplicates([
      { name: 'Anna Maria', surname: 'Puig', email: 'am@x.org' },
      { name: 'Anna  Maria', surname: 'Puig', email: 'am@x.org' },
    ])
    expect(groups).toEqual([{ id: '0:email', keys: ['email'], rows: [0, 1] }])
  })

  it('still pairs rows sharing a member number that is not an email', () => {
    const groups = findDuplicates([
      { memberNumber: '-', name: 'Anna' },
      { memberNumber: '-', name: 'Pere' },
    ])
    expect(groups).toEqual([{ id: '0:memberNumber', keys: ['memberNumber'], rows: [0, 1] }])
  })
})

describe('detectIssues', () => {
  it('reports every row and the duplicates', () => {
    const records = [
      { name: 'Anna', email: 'anna@x.org' },
      { name: 'Pere', phone: '612345678' },
      { name: 'Laia', email: 'laia@', phone: '' },
    ]
    expect(detectIssues(records).rows).toEqual([[], [], [{ kind: 'invalid_email', field: 'email' }]])
  })
})
