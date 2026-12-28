import type { ReviewQueueItem } from '~src/queries/member-imports'
import type { Member } from '~src/queries/members'
import { reviewReasonCase } from './reviewReason'

const member = (overrides: Partial<Member>): Member => ({
  memberNumber: '',
  name: '',
  surname: '',
  email: '',
  password: '',
  phone: '',
  nationalId: '',
  birthDate: '',
  ...overrides,
})

const item = (
  reason: ReviewQueueItem['reason'],
  candidates: Member[],
  overrides: Partial<ReviewQueueItem> = {}
): ReviewQueueItem => ({
  id: 'r1',
  reason,
  createdAt: '2026-12-01T10:00:00Z',
  source: { row: 1 },
  member: member({ name: 'Biel', surname: 'Tarrés', memberNumber: '0058' }),
  candidates,
  ...overrides,
})

const marc = member({ id: 'm1', name: 'Marc', surname: 'Serra', memberNumber: '0058' })

describe('reviewReasonCase', () => {
  it('names the count of members that match, when two or more do', () => {
    expect(reviewReasonCase(item('multipleMatches', [marc, marc], { candidateCount: 3 }))).toEqual({
      reason: 'multipleMatches',
      count: 3,
    })
    expect(reviewReasonCase(item('multipleMatches', [marc, marc]))).toEqual({ reason: 'multipleMatches', count: 2 })
  })

  it('names nothing for multiple matches with one candidate', () => {
    expect(reviewReasonCase(item('multipleMatches', [marc]))).toEqual({ reason: 'multipleMatches' })
  })

  it('names the candidate and its member number for an email shared with another name', () => {
    expect(reviewReasonCase(item('nameMismatch', [marc]))).toEqual({
      reason: 'nameMismatch',
      name: 'Marc Serra',
      number: '0058',
    })
  })

  it('names the candidate without a number for an email shared with another name', () => {
    const noNumber = member({ id: 'm2', name: 'Marc', surname: 'Serra' })
    expect(reviewReasonCase(item('nameMismatch', [noNumber]))).toEqual({
      reason: 'nameMismatch',
      name: 'Marc Serra',
    })
  })

  it('names the candidate and its number for a name match', () => {
    expect(reviewReasonCase(item('nameMatch', [marc]))).toEqual({
      reason: 'nameMatch',
      name: 'Marc Serra',
      number: '0058',
    })
  })

  it('picks the member number when both sides have one and they differ', () => {
    const file = item('identifierConflict', [marc], {
      member: member({ name: 'Marc', surname: 'Serra', memberNumber: '0061' }),
    })
    expect(reviewReasonCase(file)).toEqual({
      reason: 'identifierConflict',
      name: 'Marc Serra',
      number: '0058',
      identifier: 'memberNumber',
    })
  })

  it('picks the national ID when the member numbers match and the IDs differ', () => {
    const listed = member({ id: 'm1', name: 'Marc', surname: 'Serra', memberNumber: '0058', nationalId: '111' })
    const file = item('identifierConflict', [listed], {
      member: member({ name: 'Marc', surname: 'Serra', memberNumber: '0058', nationalId: '222' }),
    })
    expect(reviewReasonCase(file)).toEqual({
      reason: 'identifierConflict',
      name: 'Marc Serra',
      identifier: 'nationalId',
    })
  })

  it('compares member numbers and IDs ignoring case', () => {
    const listed = member({ id: 'm1', name: 'Marc', memberNumber: 'AB1', nationalId: 'x1' })
    const file = item('identifierConflict', [listed], {
      member: member({ name: 'Marc', memberNumber: 'ab1', nationalId: 'Y2' }),
    })
    expect(reviewReasonCase(file)).toEqual({ reason: 'identifierConflict', name: 'Marc', identifier: 'nationalId' })
  })

  it('names nothing for a duplicate in the file or a census conflict', () => {
    expect(reviewReasonCase(item('duplicateInFile', [marc]))).toEqual({ reason: 'duplicateInFile' })
    expect(reviewReasonCase(item('censusConflict', [marc]))).toEqual({ reason: 'censusConflict' })
  })

  it('names no candidate when there is none', () => {
    expect(reviewReasonCase(item('nameMismatch', []))).toEqual({ reason: 'nameMismatch' })
    expect(reviewReasonCase(item('identifierConflict', []))).toEqual({ reason: 'identifierConflict' })
  })
})
