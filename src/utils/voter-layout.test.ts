import type { VotingProcessResponse } from '@vocdoni/api-types'
import {
  showsAllQuestions,
  showsOpenSetTogether,
  voterLayoutChoice,
  voterLayoutMetadata,
  voterQuestionsChoice,
  voterQuestionsMetadata,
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
    expect(showsOpenSetTogether(process([q('together')], 'PAUSED'))).toBe(true)
    expect(showsOpenSetTogether(process([q('oneByOne')], 'PAUSED'))).toBe(false)
    expect(showsOpenSetTogether(null)).toBe(false)
    expect(showsOpenSetTogether(undefined)).toBe(false)
  })

  it('reads the first valid questions choice and ignores unknown values or non-strings', () => {
    const v = (voterQuestions?: unknown) => ({ metadata: voterQuestions === undefined ? {} : { voterQuestions } })
    expect(voterQuestionsChoice([v('all')])).toBe('all')
    expect(voterQuestionsChoice([v('open')])).toBe('open')
    expect(voterQuestionsChoice([v('every'), v(1), v(true), v('all')])).toBe('all')
    expect(voterQuestionsChoice([v(), v('open'), v('all')])).toBe('open')
    expect(voterQuestionsChoice([v(['all'])])).toBeNull()
    expect(voterQuestionsChoice([v()])).toBeNull()
    expect(voterQuestionsChoice(undefined)).toBeNull()
    expect(voterLayoutChoice([q(1), q({ together: true })])).toBeNull()
  })

  it('shows every question on any vote whose questions say all', () => {
    const v = (voterQuestions?: string) => ({ metadata: voterQuestions ? { voterQuestions } : {} })
    expect(showsAllQuestions(process([v('all')], 'PAUSED'))).toBe(true)
    expect(showsAllQuestions(process([v('all')]))).toBe(true)
    expect(showsAllQuestions(process([v('open')]))).toBe(false)
    expect(showsAllQuestions(process([v('open')], 'PAUSED'))).toBe(false)
    expect(showsAllQuestions(process([v()], 'PAUSED'))).toBe(false)
    expect(showsAllQuestions(null)).toBe(false)
  })

  it('writes the questions choice to every question', () => {
    expect(voterQuestionsMetadata(true)).toEqual({ voterQuestions: 'all' })
    expect(voterQuestionsMetadata(false)).toEqual({ voterQuestions: 'open' })
  })

  it('writes the layout choice to every question', () => {
    expect(voterLayoutMetadata(true)).toEqual({ voterLayout: 'oneByOne' })
    expect(voterLayoutMetadata(false)).toEqual({ voterLayout: 'together' })
  })
})
