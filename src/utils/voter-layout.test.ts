import type { VotingProcessResponse } from '@vocdoni/api-types'
import {
  showsOpenSetTogether,
  turnoutIsFloor,
  voterLayoutChoice,
  voterLayoutMetadata,
  withoutVoterLayout,
  withoutVoterQuestions,
} from './voter-layout'

const q = (voterLayout?: unknown) => ({ metadata: voterLayout === undefined ? { choices: [] } : { voterLayout } })

const process = (questions: unknown[], initialStatus?: 'PAUSED') =>
  ({ initialStatus, questions }) as unknown as VotingProcessResponse

describe('voter layout', () => {
  it('reads the first valid choice and ignores unknown values', () => {
    expect(voterLayoutChoice([q('together')])).toBe('together')
    expect(voterLayoutChoice([q('oneByOne')])).toBe('oneByOne')
    expect(voterLayoutChoice([q('sideways'), q('together')])).toBe('together')
    expect(voterLayoutChoice([q(), q('oneByOne'), q('together')])).toBe('oneByOne')
    expect(voterLayoutChoice([q('sideways')])).toBeNull()
    expect(voterLayoutChoice([q()])).toBeNull()
    expect(voterLayoutChoice(null)).toBeNull()
  })

  it('shows the questions together on any vote with the together choice', () => {
    expect(showsOpenSetTogether(process([q('together')]))).toBe(true)
    expect(showsOpenSetTogether(process([q()], 'PAUSED'))).toBe(false)
    expect(showsOpenSetTogether(process([q()]))).toBe(true)
    expect(showsOpenSetTogether(process([q(), q()]))).toBe(true)
    expect(showsOpenSetTogether(process([q('sideways')]))).toBe(true)
    expect(showsOpenSetTogether(process([q('oneByOne')]))).toBe(false)
    expect(showsOpenSetTogether(process([q('together')], 'PAUSED'))).toBe(true)
    expect(showsOpenSetTogether(process([q('oneByOne')], 'PAUSED'))).toBe(false)
    expect(showsOpenSetTogether(null)).toBe(false)
    expect(showsOpenSetTogether(undefined)).toBe(false)
  })

  it('counts turnout as a floor on a vote that started paused or has two or more questions', () => {
    expect(turnoutIsFloor(process([q()], 'PAUSED'))).toBe(true)
    expect(turnoutIsFloor(process([q('together'), q('together')], 'PAUSED'))).toBe(true)
    expect(turnoutIsFloor(process([q(), q()], 'PAUSED'))).toBe(true)
    expect(turnoutIsFloor(process([q(), q()]))).toBe(true)
    expect(turnoutIsFloor(process([q('oneByOne'), q('oneByOne')]))).toBe(true)
    expect(turnoutIsFloor(process([q('together'), q('together')]))).toBe(true)
    expect(turnoutIsFloor(process([q()]))).toBe(false)
    expect(turnoutIsFloor(null)).toBe(false)
  })

  it('ignores a layout value that is not a string', () => {
    expect(voterLayoutChoice([q(1), q({ together: true })])).toBeNull()
  })

  it('drops the stored questions choice and keeps the rest', () => {
    const metadata = { voterLayout: 'together', voterQuestions: 'open', voterResults: 'shown' }
    expect(withoutVoterQuestions(metadata)).toEqual({ voterLayout: 'together', voterResults: 'shown' })
    expect(withoutVoterQuestions(undefined)).toBeUndefined()
    expect(withoutVoterLayout(metadata)).toEqual({ voterResults: 'shown' })
  })

  it('writes the layout choice to every question', () => {
    expect(voterLayoutMetadata(true)).toEqual({ voterLayout: 'oneByOne' })
    expect(voterLayoutMetadata(false)).toEqual({ voterLayout: 'together' })
  })
})
