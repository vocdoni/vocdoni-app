import type { VotingProcessResponse, VotingProcessResultsResponse } from '@vocdoni/api-types'
import { participationOf, questionParticipationOf, sharesOf } from './participation'

const election = (votes: number[], identifiedUsers?: number, size: number | undefined = 312) =>
  ({
    census: { size },
    questions: votes.map((voteCount, index) => ({ id: `q${index}`, results: { voteCount } })),
    ...(identifiedUsers === undefined ? {} : { results: { voteCount: Math.max(...votes), identifiedUsers } }),
  }) as unknown as VotingProcessResponse
const results = (voteCount: number, identifiedUsers?: number) =>
  ({ id: 'p1', questions: [{ questionId: 'q0', voteCount }], identifiedUsers }) as VotingProcessResultsResponse

describe('participationOf', () => {
  it('counts who identified over the census, voted or not', () => {
    expect(participationOf(election([184, 179], 201), null, true)).toEqual({ tookPart: 201, census: 312 })
    expect(participationOf(election([0], 0), null, true)).toEqual({ tookPart: 0, census: 312 })
  })

  it('reads the served results when the process read has no count', () => {
    expect(participationOf(election([184]), results(184, 201), true)).toEqual({ tookPart: 201, census: 312 })
  })

  it('never compares the count of one read with the votes of another', () => {
    // The results are fresher: 203 votes there do not make 201 logins here an incomplete record.
    expect(participationOf(election([200], 201), results(203, 204), true)).toEqual({ tookPart: 201, census: 312 })
  })

  it('tells nothing when the record is incomplete, the census is smaller or unknown, or the viewer cannot manage', () => {
    expect(participationOf(election([184], 20), null, true)).toBeUndefined()
    expect(participationOf(election([184]), results(184, 20), true)).toBeUndefined()
    expect(participationOf(election([184], 201, 200), null, true)).toBeUndefined()
    expect(participationOf(election([184], 201, 0), null, true)).toBeUndefined()
    expect(participationOf(election([184]), results(184), true)).toBeUndefined()
    expect(participationOf(election([184], 201), null, false)).toBeUndefined()
  })
})

describe('questionParticipationOf', () => {
  it('counts its votes and who had identified by its close', () => {
    expect(questionParticipationOf({ voteCount: 184, identifiedUsers: 201 })).toEqual({ voted: 184, participants: 201 })
    expect(questionParticipationOf({ voteCount: 5, abstentions: 4 })).toEqual({ voted: 5, participants: 9 })
  })

  it('adds the abstention of the served results to the votes of the process read', () => {
    const served = { voteCount: 180, identifiedUsers: 190 }
    expect(questionParticipationOf({ voteCount: 181 }, served)).toEqual({ voted: 181, participants: 191 })
    expect(questionParticipationOf(undefined, served)).toEqual({ voted: 180, participants: 190 })
  })

  it('tells nothing without a record, or with fewer logins than votes', () => {
    expect(questionParticipationOf({ voteCount: 184 })).toBeUndefined()
    expect(questionParticipationOf({ voteCount: 181, identifiedUsers: 180 })).toBeUndefined()
    expect(questionParticipationOf({ voteCount: 181 }, { voteCount: 181, identifiedUsers: 0 })).toBeUndefined()
  })
})

describe('sharesOf', () => {
  it('adds up to 100, and rounds no partial share to 0 or 100', () => {
    expect(sharesOf(1, 8)).toEqual({ percent: 13, rest: 87 })
    expect(sharesOf(311, 312)).toEqual({ percent: 99, rest: 1 })
    expect(sharesOf(1, 400)).toEqual({ percent: 1, rest: 99 })
    expect(sharesOf(0, 10)).toEqual({ percent: 0, rest: 100 })
  })
})
