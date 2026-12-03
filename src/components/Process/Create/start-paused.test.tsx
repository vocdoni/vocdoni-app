import type { VotingProcessResponse } from '@vocdoni/api-types'
import type { ReactNode } from 'react'
import { AllProviders, renderHook } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { CensusTypes } from '../Census/CensusType'
import { defaultProcessValues, defaultQuestion, Process } from './common'
import { votingProcessToForm } from './draft-mapping'
import { useFormToVotingProcessRequest } from './index'

vi.mock('~components/AnalyticsProvider', () => ({ useAnalytics: () => ({ trackPlausibleEvent: vi.fn() }) }))

const censusSpec = { type: CensusTypes.CSP } as never

const build = (startPaused: boolean, flag: boolean, over: Partial<Process> = {}) => {
  setReactProvidersMock({
    useOrganization: vi.fn().mockReturnValue({ organization: { address: 'org-address' } }),
  })
  const { result } = renderHook(() => useFormToVotingProcessRequest(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AllProviders appEnv={{ QUESTION_BY_QUESTION: flag }}>{children}</AllProviders>
    ),
  })

  return result.current({ ...defaultProcessValues, title: 'Vote', startPaused, ...over }, censusSpec)
}

describe('useFormToVotingProcessRequest start paused', () => {
  it.each([true, false])('sends initialStatus PAUSED when the questions start paused (flag %s)', (flag) => {
    expect(build(true, flag)).toMatchObject({ initialStatus: 'PAUSED' })
  })

  it.each([true, false])('always commits the metadata hash (paused %s)', (paused) => {
    expect(build(paused, true)).toMatchObject({ commitMetadataHash: true })
  })

  it.each([true, false])('leaves initialStatus out when the questions start open (flag %s)', (flag) => {
    expect(build(false, flag)).not.toHaveProperty('initialStatus')
  })
})

describe('useFormToVotingProcessRequest results for voters', () => {
  it.each([false, true])('writes the choice on every question (startPaused %s)', (startPaused) => {
    const questions = [defaultQuestion, defaultQuestion]
    // The layout goes on every vote, together by default.
    const layout = { voterLayout: 'together' }
    const on = build(startPaused, true, { showVoterResults: true, questions })
    expect(on.questions.map((question) => question.metadata)).toEqual([
      { voterResults: 'shown', ...layout },
      { voterResults: 'shown', ...layout },
    ])
    const off = build(startPaused, true, { showVoterResults: false, questions })
    expect(off.questions.map((question) => question.metadata)).toEqual([
      { voterResults: 'hidden', ...layout },
      { voterResults: 'hidden', ...layout },
    ])
  })

  it('keeps the choices metadata beside it', () => {
    const question = { ...defaultQuestion, extendedInfo: true, options: [{ option: 'A', description: 'Why' }] }
    const request = build(true, true, { showVoterResults: true, questions: [question] })
    expect(request.questions[0].metadata).toMatchObject({ voterResults: 'shown', choices: [{ value: 0 }] })
  })
})

describe('useFormToVotingProcessRequest voter layout', () => {
  const metadataOf = (request: ReturnType<typeof build>) => request.questions.map((question) => question.metadata)

  it.each([
    [false, false, 'together'],
    [false, true, 'oneByOne'],
    [true, false, 'together'],
    [true, true, 'oneByOne'],
  ])(
    'writes the layout on every question with the flag on (startPaused %s, oneByOne %s)',
    (startPaused, oneByOne, voterLayout) => {
      const request = build(startPaused, true, { oneByOne, questions: [defaultQuestion, defaultQuestion] })
      expect(metadataOf(request)).toEqual([
        expect.objectContaining({ voterLayout }),
        expect.objectContaining({ voterLayout }),
      ])
    }
  )

  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])('never writes which questions voters see (startPaused %s, flag %s)', (startPaused, flag) => {
    const request = build(startPaused, flag, { questions: [defaultQuestion, defaultQuestion] })
    metadataOf(request).forEach((metadata) => expect(metadata).not.toHaveProperty('voterQuestions'))
  })

  it('writes no layout from a new form with the flag off', () => {
    const request = build(false, false, { questions: [defaultQuestion] })
    expect(request.questions[0].metadata).toEqual({ voterResults: 'hidden' })
  })

  it.each([
    [false, 'together'],
    [true, 'oneByOne'],
  ])('keeps the stored layout of a draft saved with the flag off (oneByOne %s)', (oneByOne, voterLayout) => {
    const request = build(false, false, { oneByOne, draftLayout: true, questions: [defaultQuestion] })
    expect(request.questions[0].metadata).toEqual({ voterResults: 'hidden', voterLayout })
  })
})

describe('the two voter layout choices round trip', () => {
  const combinations = [true, false].flatMap((oneByOne) =>
    [true, false].map((startPaused) => ({ oneByOne, startPaused }))
  )

  it.each(combinations)('restores what it wrote (oneByOne $oneByOne, startPaused $startPaused)', (choices) => {
    const request = build(choices.startPaused, true, { ...choices, questions: [defaultQuestion, defaultQuestion] })
    const stored = {
      initialStatus: request.initialStatus,
      questions: request.questions.map((question, index) => ({ ...question, id: `q${index}` })),
    } as unknown as VotingProcessResponse
    expect(votingProcessToForm(stored)).toMatchObject(choices)
  })
})
