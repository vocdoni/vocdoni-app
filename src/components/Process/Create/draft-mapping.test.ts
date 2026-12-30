import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import { defaultProcessValues, SelectorTypes } from './common'
import { toOptionImage, votingProcessToCreateRequest, votingProcessToForm } from './draft-mapping'
import { buildCensusSpec } from '.'

const BALLOT_PROTOCOL = {
  costExponent: 1,
  costFromWeight: false,
  maxVoteOverwrites: 0,
  maxCount: 1,
  maxValue: 1,
  maxTotalCost: 1,
  uniqueValues: false,
}

type MockChoice = { title: string; description?: string; image?: string }

const question = (choices: MockChoice[], overrides: Partial<VotingProcessQuestion> = {}): VotingProcessQuestion => {
  const hasMeta = choices.some((c) => c.description !== undefined || c.image !== undefined)

  return {
    id: 'question-1',
    parentProcessId: 'process-1',
    title: { default: 'Question title' },
    description: { default: 'Question description' },
    choices: choices.map((choice, index) => ({ title: { default: choice.title }, value: index })),
    ballotProtocol: BALLOT_PROTOCOL,
    type: 'singlechoice',
    secretUntilTheEnd: false,
    status: 'ONGOING',
    metadata: hasMeta
      ? { choices: choices.map((c, index) => ({ value: index, description: c.description, image: c.image })) }
      : undefined,
    ...overrides,
  }
}

const process = (overrides: Partial<VotingProcessResponse> = {}): VotingProcessResponse =>
  ({
    id: 'process-1',
    orgAddress: 'organization',
    published: false,
    title: { default: 'Process title' },
    description: { default: 'Process description' },
    census: {},
    questions: [question([{ title: 'Option 1' }, { title: 'Option 2' }])],
    ...overrides,
  }) as VotingProcessResponse

describe('toOptionImage', () => {
  const whole = 'https://example.com/whole.jpg'
  const cut = 'https://example.com/cut.jpg'

  it.each([
    ['a plain URL', whole, { default: whole }],
    ['both sizes', { default: whole, thumbnail: cut }, { default: whole, thumbnail: cut }],
    ['only the whole image', { default: whole }, { default: whole }],
    ['only the thumbnail', { thumbnail: cut }, { default: cut }],
    ['an empty whole image', { default: '', thumbnail: cut }, { default: cut }],
    ['an unusable thumbnail', { default: whole, thumbnail: 7 }, { default: whole }],
    ['an empty thumbnail', { default: whole, thumbnail: '' }, { default: whole }],
  ])('reads %s', (_, raw, image) => {
    expect(toOptionImage(raw)).toStrictEqual(image)
  })

  it.each([undefined, null, '', 7, {}, { default: '' }, { default: 7 }, { url: whole }])(
    'finds no image in %j',
    (raw) => {
      expect(toOptionImage(raw)).toBeUndefined()
    }
  )

  describe('the area that was chosen', () => {
    const area = { x: 0.125, y: 0, width: 0.5, height: 0.6667 }

    it.each([
      ['as it was stored', area, area],
      ['the whole image', { x: 0, y: 0, width: 1, height: 1 }, { x: 0, y: 0, width: 1, height: 1 }],
      [
        'one that the rounding took out of the image',
        { x: 0.3334, y: 0.5001, width: 0.6667, height: 0.5 },
        { x: 0.3334, y: 0.5001, width: 0.6667, height: 0.5 },
      ],
      ['without what is not part of it', { ...area, zoom: 2 }, area],
    ])('is read: %s', (_, stored, read) => {
      expect(toOptionImage({ default: whole, thumbnail: cut, area: stored })).toStrictEqual({
        default: whole,
        thumbnail: cut,
        area: read,
      })
    })

    it.each([
      ['not an object', 'left'],
      ['null', null],
      ['a list', [0, 0, 1, 1]],
      ['empty', {}],
      ['without a side', { x: 0, y: 0, width: 1 }],
      ['with a side as a text', { ...area, width: '0.5' }],
      ['with a side that is null', { ...area, x: null }],
      ['with a side that is not a number', { ...area, y: NaN }],
      ['endless', { ...area, height: Infinity }],
      ['left of the image', { ...area, x: -0.01 }],
      ['above the image', { ...area, y: -0.01 }],
      ['without width', { ...area, width: 0 }],
      ['without height', { ...area, height: 0 }],
      ['inside out', { ...area, width: -0.5 }],
      ['past the right edge', { ...area, x: 0.502 }],
      ['past the bottom edge', { ...area, y: 0.3353 }],
      ['in pixels', { x: 100, y: 0, width: 800, height: 600 }],
    ])('is left out, and the image is read all the same, when it is %s', (_, stored) => {
      expect(toOptionImage({ default: whole, thumbnail: cut, area: stored })).toStrictEqual({
        default: whole,
        thumbnail: cut,
      })
    })

    // Nothing shows it then
    it.each([
      ['a cut', { default: whole, area }, { default: whole }],
      ['a whole image', { thumbnail: cut, area }, { default: cut }],
    ])('is left out without %s', (_, raw, image) => {
      expect(toOptionImage(raw)).toStrictEqual(image)
    })
  })
})

describe('votingProcessToForm', () => {
  it('restores the process texts and its questions', () => {
    const form = votingProcessToForm(process())

    expect(form.title).toBe('Process title')
    expect(form.description).toBe('Process description')
    expect(form.questions).toEqual([
      {
        title: 'Question title',
        description: 'Question description',
        type: SelectorTypes.Single,
        extendedInfo: false,
        minNumberOfChoices: null,
        maxNumberOfChoices: null,
        options: [
          { option: 'Option 1', description: undefined, image: undefined },
          { option: 'Option 2', description: undefined, image: undefined },
        ],
      },
    ])
  })

  it('maps a process that started paused to the start paused option', () => {
    const paused = process({ initialStatus: 'PAUSED' } as Partial<VotingProcessResponse>)

    expect(votingProcessToForm(paused).startPaused).toBe(true)
    expect(votingProcessToForm(process()).startPaused).toBe(false)
  })

  describe('the one by one switch', () => {
    const withLayout = (voterLayout?: string) =>
      question([{ title: 'Option 1' }], { id: 'q1', metadata: voterLayout ? { voterLayout } : undefined })

    it('reads a vote that predates the choice as its voters see it: on when it started paused, off otherwise', () => {
      expect(
        votingProcessToForm(process({ initialStatus: 'PAUSED', questions: [withLayout()] } as never)).oneByOne
      ).toBe(true)
      expect(votingProcessToForm(process({ questions: [withLayout()] })).oneByOne).toBe(false)
    })

    it('reads off when the questions say together, and on when they say one by one, paused or not', () => {
      const together = process({ initialStatus: 'PAUSED', questions: [withLayout('together')] } as never)
      const oneByOne = process({ initialStatus: 'PAUSED', questions: [withLayout('oneByOne')] } as never)

      expect(votingProcessToForm(together).oneByOne).toBe(false)
      expect(votingProcessToForm(oneByOne).oneByOne).toBe(true)
      expect(votingProcessToForm(process({ questions: [withLayout('together')] })).oneByOne).toBe(false)
      expect(votingProcessToForm(process({ questions: [withLayout('oneByOne')] })).oneByOne).toBe(true)
    })

    it('remembers a stored layout, either one, so a save with the flag off keeps it', () => {
      expect(votingProcessToForm(process({ questions: [withLayout('together')] })).draftLayout).toBe(true)
      expect(votingProcessToForm(process({ questions: [withLayout('oneByOne')] })).draftLayout).toBe(true)
      expect(votingProcessToForm(process({ questions: [withLayout()] })).draftLayout).toBe(false)
      expect(votingProcessToForm(process({ questions: [withLayout('sideways')] })).draftLayout).toBe(false)
    })
  })

  it('ignores a stored questions choice', () => {
    const stored = question([{ title: 'Option 1' }], { id: 'q1', metadata: { voterQuestions: 'all' } })
    expect(votingProcessToForm(process({ questions: [stored] }))).not.toHaveProperty('showAllQuestions')
  })

  it('restores a draft with no questions as a new form: one per screen off', () => {
    expect(votingProcessToForm(process({ questions: [] })).oneByOne).toBe(false)
  })

  describe('results on the voter screen', () => {
    const withKey = (id: string) => question([{ title: 'Option 1' }], { id, metadata: { voterResults: 'perQuestion' } })

    it('turns the switch on in either mode when the questions say shown', () => {
      const stored = process({ initialStatus: 'PAUSED', questions: [withKey('q1'), withKey('q2')] } as never)
      expect(votingProcessToForm(stored).showVoterResults).toBe(true)
      expect(votingProcessToForm(process({ questions: [withKey('q1')] })).showVoterResults).toBe(true)
    })

    it('stays off when hidden or without the key', () => {
      const hidden = question([{ title: 'Option 1' }], { id: 'q1', metadata: { voterResults: 'hidden' } })
      expect(votingProcessToForm(process({ questions: [hidden] })).showVoterResults).toBe(false)
      expect(votingProcessToForm(process({ initialStatus: 'PAUSED' } as never)).showVoterResults).toBe(false)
    })

    it('keeps the key on a clone request', () => {
      const request = votingProcessToCreateRequest(
        process({ initialStatus: 'PAUSED', questions: [withKey('q1')] } as never),
        'organization'
      )
      expect(request.questions[0].metadata).toEqual({ voterResults: 'perQuestion' })
    })
  })

  describe('extended info', () => {
    it('is off when no choice carries a description or an image', () => {
      expect(votingProcessToForm(process()).questions[0].extendedInfo).toBe(false)
    })

    it.each([
      ['a description', { title: 'Option 1', description: 'Why' }],
      ['an image', { title: 'Option 1', image: 'https://example.com/1.png' }],
    ])('is on when a choice carries %s', (_label, choice) => {
      const form = votingProcessToForm(process({ questions: [question([choice, { title: 'Option 2' }])] }))

      expect(form.questions[0].extendedInfo).toBe(true)
    })

    it.each([
      ['description', { title: 'Option 1', description: '' }],
      ['image', { title: 'Option 1', image: '' }],
    ])('stays on when the stored %s is empty', (_label, choice) => {
      // The wizard only writes `metadata.choices` when the toggle is on, so the
      // block being there is the signal — its contents may still be empty.
      const form = votingProcessToForm(process({ questions: [question([choice, { title: 'Option 2' }])] }))

      expect(form.questions[0].extendedInfo).toBe(true)
    })

    it('survives a round-trip of a toggle enabled but not yet filled in', () => {
      // Enabling the toggle without typing anything emits
      // `{ value, description: undefined, image: undefined }`, and JSON drops the
      // undefined members — so what comes back is a bare `{ value }`. Inferring
      // the flag from the contents lost the toggle on reload.
      const enabledButEmpty = question([{ title: 'Option 1' }], {
        metadata: { choices: [{ value: 0, description: undefined, image: undefined }] },
      })
      const stored = JSON.parse(JSON.stringify(enabledButEmpty))

      expect(stored.metadata.choices).toEqual([{ value: 0 }])
      expect(votingProcessToForm(process({ questions: [stored] })).questions[0].extendedInfo).toBe(true)
    })

    it('is restored per question', () => {
      const form = votingProcessToForm(
        process({
          questions: [
            question([{ title: 'Option 1', description: 'Why' }]),
            question([{ title: 'Option 1' }], { id: 'question-2' }),
          ],
        })
      )

      expect(form.questions.map((q) => q.extendedInfo)).toEqual([true, false])
    })

    describe('blank choice', () => {
      const withBlank = (blank: boolean) =>
        process({
          questions: [
            question([{ title: 'Option 1' }, { title: 'Option 2' }], {
              choices: [
                { title: { default: 'Option 1' }, value: 0 },
                { title: { default: 'Option 2' }, value: 1 },
                ...(blank ? [{ title: { default: 'Blank vote' }, value: 2, blank: true }] : []),
              ] as VotingProcessQuestion['choices'],
            }),
          ],
        })

      it('restores the blank choice as the toggle, not as an option', () => {
        const form = votingProcessToForm(withBlank(true))

        expect(form.questions[0].blankChoice).toBe(true)
        expect(form.questions[0].options.map((option) => option.option)).toEqual(['Option 1', 'Option 2'])
      })

      it('keeps the stored title of the blank choice', () => {
        const form = votingProcessToForm(
          process({
            questions: [
              question([{ title: 'Option 1' }, { title: 'Option 2' }], {
                choices: [
                  { title: { default: 'Option 1' }, value: 0 },
                  { title: { default: 'Option 2' }, value: 1 },
                  { title: { default: 'Vot en blanc' }, value: 2, blank: true },
                ] as VotingProcessQuestion['choices'],
              }),
            ],
          })
        )

        expect(form.questions[0].blankChoiceTitle).toBe('Vot en blanc')
      })

      it('leaves the flag off when the question has no blank choice', () => {
        const form = votingProcessToForm(withBlank(false))

        expect(form.questions[0].blankChoice).toBeFalsy()
        expect(form.questions[0].options).toHaveLength(2)
      })

      it('caps a restored limit at the options when it falls back to a protocol counting the blank group', () => {
        const [first] = votingProcessToForm(
          process({
            questions: [
              {
                ...question([{ title: 'A' }, { title: 'B' }, { title: 'C' }], {
                  type: 'multichoice',
                  secretUntilTheEnd: true,
                  typeSetup: undefined,
                }),
                choices: [
                  { title: { default: 'A' }, value: 0 },
                  { title: { default: 'B' }, value: 1 },
                  { title: { default: 'C' }, value: 2 },
                  { title: { default: 'Blank vote' }, value: 3, blank: true },
                  { title: { default: 'Blank vote' }, value: 4, blank: true },
                ] as VotingProcessQuestion['choices'],
                ballotProtocol: { ...BALLOT_PROTOCOL, maxCount: 5 },
              },
            ],
          })
        ).questions

        expect(first.maxNumberOfChoices).toBe(3)
        expect(first.blankChoice).toBe(true)
        expect(first.options).toHaveLength(3)
      })

      it('does not count the blank choice in the restored multi-choice limit', () => {
        const [first] = votingProcessToForm(
          process({
            questions: [
              {
                ...question([{ title: 'A' }, { title: 'B' }], { type: 'multichoice', typeSetup: undefined }),
                choices: [
                  { title: { default: 'A' }, value: 0 },
                  { title: { default: 'B' }, value: 1 },
                  { title: { default: 'Blank vote' }, value: 2, blank: true },
                ] as VotingProcessQuestion['choices'],
                ballotProtocol: undefined,
              },
            ],
          })
        ).questions

        expect(first.blankChoice).toBe(true)
        expect(first.maxNumberOfChoices).toBe(2)
      })
    })

    it('maps each choice back to its own description and image', () => {
      const form = votingProcessToForm(
        process({
          questions: [
            question([
              { title: 'Option 1', description: 'Why 1', image: 'https://example.com/1.png' },
              { title: 'Option 2' },
            ]),
          ],
        })
      )

      expect(form.questions[0].options).toEqual([
        { option: 'Option 1', description: 'Why 1', image: { default: 'https://example.com/1.png' } },
        { option: 'Option 2', description: undefined, image: undefined },
      ])
    })

    it('tolerates question metadata without a choices list', () => {
      const form = votingProcessToForm(
        process({ questions: [question([{ title: 'Option 1' }], { metadata: { something: 'else' } })] })
      )

      expect(form.questions[0].extendedInfo).toBe(false)
      expect(form.questions[0].options).toEqual([{ option: 'Option 1', description: undefined, image: undefined }])
    })
  })

  describe('question type', () => {
    it('maps a single-choice question without choice limits', () => {
      const [first] = votingProcessToForm(process()).questions

      expect(first.type).toBe(SelectorTypes.Single)
      expect(first.minNumberOfChoices).toBeNull()
      expect(first.maxNumberOfChoices).toBeNull()
    })

    it('maps a multi-choice question with its limits', () => {
      const [first] = votingProcessToForm(
        process({
          questions: [
            question([{ title: 'A' }, { title: 'B' }, { title: 'C' }], {
              type: 'multichoice',
              typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: true },
            }),
          ],
        })
      ).questions

      expect(first.type).toBe(SelectorTypes.Multiple)
      expect(first.minNumberOfChoices).toBe(1)
      expect(first.maxNumberOfChoices).toBe(2)
    })

    it('keeps every question on its own type and limits', () => {
      const form = votingProcessToForm(
        process({
          questions: [
            question([{ title: 'A' }, { title: 'B' }]),
            question([{ title: 'A' }, { title: 'B' }, { title: 'C' }], {
              id: 'question-2',
              type: 'multichoice',
              typeSetup: { maxChoices: 3, minChoices: 2, uniqueChoices: true },
            }),
          ],
        })
      )

      expect(form.questions.map((q) => q.type)).toEqual([SelectorTypes.Single, SelectorTypes.Multiple])
      expect(form.questions.map((q) => q.minNumberOfChoices)).toEqual([null, 2])
      expect(form.questions.map((q) => q.maxNumberOfChoices)).toEqual([null, 3])
    })

    it('falls back to the ballot protocol max count when the type setup is missing', () => {
      const [first] = votingProcessToForm(
        process({
          questions: [
            question([{ title: 'A' }, { title: 'B' }], {
              type: 'multichoice',
              typeSetup: undefined,
              ballotProtocol: { ...BALLOT_PROTOCOL, maxCount: 2 },
            }),
          ],
        })
      ).questions

      expect(first.maxNumberOfChoices).toBe(2)
    })
  })

  describe('schedule', () => {
    it('marks the process as auto-starting when it has no start date', () => {
      const form = votingProcessToForm(process({ endDate: '2026-03-02T18:30:00Z' }))

      expect(form.autoStart).toBe(true)
      expect(form.startDate).toBe('')
      expect(form.startTime).toBe('')
    })

    it('splits the stored dates into the wizard date and time fields', () => {
      // Built from local-time parts so the assertion holds in any timezone: the
      // wizard edits local wall-clock values, the API stores instants.
      const start = new Date(2026, 2, 1, 9, 15)
      const form = votingProcessToForm(process({ startDate: start.toISOString() }))

      expect(form.autoStart).toBe(false)
      expect(form.startDate).toBe('2026-03-01')
      expect(form.startTime).toBe('09:15')
    })
  })

  describe('census', () => {
    it('restores the credentials and the two-factor method', () => {
      const form = votingProcessToForm(
        process({ census: { weighted: true, authFields: ['memberNumber'], twoFaFields: ['email', 'phone'] } })
      )

      expect(form.weightedVote).toBe(true)
      expect(form.census).toEqual({
        credentials: ['memberNumber'],
        use2FA: true,
        use2FAMethod: 'voter_choice',
      })
    })

    it.each([
      [['email'], 'email'],
      [['phone'], 'sms'],
    ])('maps %s to the %s method', (twoFaFields, expected) => {
      const form = votingProcessToForm(process({ census: { authFields: ['nationalId'], twoFaFields } as any }))

      expect(form.census?.use2FAMethod).toBe(expected)
    })

    it('leaves the credentials unset when the census has none', () => {
      expect(votingProcessToForm(process()).census).toBeNull()
    })

    // The auth dialog confirms a two-factor-only setup; reloading it as unset
    // blocked publishing a draft that was ready.
    it.each([
      [['email'], 'email'],
      [['phone'], 'sms'],
      [['email', 'phone'], 'voter_choice'],
    ] as const)('restores a two-factor-only census from %s', (twoFaFields, method) => {
      const form = votingProcessToForm(process({ census: { authFields: [], twoFaFields: [...twoFaFields] } as any }))

      expect(form.census).toEqual({ credentials: [], use2FA: true, use2FAMethod: method })
    })

    it('round-trips a two-factor-only census through the census spec', () => {
      const census = { credentials: [], use2FA: true, use2FAMethod: 'sms' as const }
      const spec = buildCensusSpec({ ...defaultProcessValues, groupId: 'group-1', census })

      expect(votingProcessToForm(process({ census: spec as any })).census).toEqual(census)
    })

    it('round-trips a certificate census through the census spec and the clone request', () => {
      const census = { credentials: ['nationalId'], use2FA: true, use2FAMethod: 'email' as const, certAuth: true }
      const spec = buildCensusSpec({ ...defaultProcessValues, groupId: 'group-1', census })

      expect(spec).toEqual({ groupId: 'group-1', authFields: ['nationalId'], twoFaFields: ['email'], certAuth: true })
      expect(votingProcessToForm(process({ census: spec })).census).toEqual(census)
      expect(votingProcessToCreateRequest(process({ census: spec }), '0xorg').census?.certAuth).toBe(true)
    })

    it('restores anonymous voting', () => {
      expect(votingProcessToForm(process({ census: { anonymous: true } })).anonymousVoting).toBe(true)
    })

    it('defaults to a private ballot when the census carries no anonymity flag', () => {
      expect(votingProcessToForm(process()).anonymousVoting).toBe(false)
    })

    it('restores the member group the census targeted', () => {
      expect(votingProcessToForm(process({ census: { groupId: 'group-1' } })).groupId).toBe('group-1')
    })

    it('targets no group for an organization-wide census', () => {
      expect(votingProcessToForm(process()).groupId).toBe('')
    })
  })

  it('hides the results when a question is secret until the end', () => {
    const secret = process({ questions: [question([{ title: 'A' }], { secretUntilTheEnd: true })] })

    expect(votingProcessToForm(secret).resultVisibility).toBe('hidden')
    expect(votingProcessToForm(process()).resultVisibility).toBe('live')
  })
})

describe('votingProcessToCreateRequest', () => {
  it('drops the source schedule so the copy is scheduled afresh', () => {
    const request = votingProcessToCreateRequest(
      process({ startDate: '2024-01-01T00:00:00Z', endDate: '2024-01-31T00:00:00Z' }),
      '0xorg'
    )

    expect(request.startDate).toBeUndefined()
    expect(request.endDate).toBeUndefined()
    expect(request.orgAddress).toBe('0xorg')
  })

  it('keeps the census group so the copy targets the same members', () => {
    const request = votingProcessToCreateRequest(process({ census: { groupId: 'group-1' } }), '0xorg')

    expect(request.census?.groupId).toBe('group-1')
  })

  it('keeps the census anonymity so the copy blind-signs too', () => {
    const request = votingProcessToCreateRequest(process({ census: { anonymous: true } }), '0xorg')

    expect(request.census?.anonymous).toBe(true)
  })

  it('keeps the named question type and sanitizes uniqueChoices on multichoice', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([{ title: 'A' }, { title: 'B' }], {
            type: 'multichoice',
            typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: true },
          }),
        ],
      }),
      '0xorg'
    )

    expect(request.questions[0]).toMatchObject({
      type: 'multichoice',
      // uniqueChoices is forced to false: the API rejects it on multichoice
      // (unsatisfiable dense 0/1 ballot), so clones of pre-fix processes are sanitized.
      typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: false },
    })
    expect(request.questions[0].ballotProtocol).toBeUndefined()
  })

  it('sends the raw ballot protocol when the question has no named type', () => {
    const request = votingProcessToCreateRequest(
      process({ questions: [question([{ title: 'A' }], { type: '' })] }),
      '0xorg'
    )

    expect(request.questions[0].type).toBeUndefined()
    expect(request.questions[0].ballotProtocol).toEqual(BALLOT_PROTOCOL)
  })

  it('keeps the blank flag on a cloned choice', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([{ title: 'A' }], {
            choices: [
              { title: { default: 'A' }, value: 0 },
              { title: { default: 'Blank vote' }, value: 1, blank: true },
            ] as VotingProcessQuestion['choices'],
          }),
        ],
      }),
      '0xorg'
    )

    expect(request.questions[0].choices).toEqual([
      { title: { default: 'A' }, value: 0 },
      { title: { default: 'Blank vote' }, value: 1, blank: true },
    ])
  })

  it('sends only the first blank of the group a cloned secret multiple-choice question reads back', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([{ title: 'A' }, { title: 'B' }, { title: 'C' }], {
            type: 'multichoice',
            secretUntilTheEnd: true,
            typeSetup: { maxChoices: 2, minChoices: 2, uniqueChoices: false },
            choices: [
              { title: { default: 'A' }, value: 0 },
              { title: { default: 'B' }, value: 1 },
              { title: { default: 'C' }, value: 2 },
              { title: { default: 'Blank vote' }, value: 3, blank: true },
              { title: { default: 'Blank vote' }, value: 4, blank: true },
            ] as VotingProcessQuestion['choices'],
          }),
        ],
      }),
      '0xorg'
    )

    expect(request.questions[0].choices).toEqual([
      { title: { default: 'A' }, value: 0 },
      { title: { default: 'B' }, value: 1 },
      { title: { default: 'C' }, value: 2 },
      { title: { default: 'Blank vote' }, value: 3, blank: true },
    ])
  })

  it('keeps the blank choice of a cloned single-choice question that is secret until the end', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([{ title: 'A' }], {
            secretUntilTheEnd: true,
            choices: [
              { title: { default: 'A' }, value: 0 },
              { title: { default: 'Blank vote' }, value: 1, blank: true },
            ] as VotingProcessQuestion['choices'],
          }),
        ],
      }),
      '0xorg'
    )

    expect(request.questions[0].choices).toEqual([
      { title: { default: 'A' }, value: 0 },
      { title: { default: 'Blank vote' }, value: 1, blank: true },
    ])
  })

  it('copies the process texts and every question with its choices', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([{ title: 'A' }, { title: 'B' }], { title: { default: 'First' } }),
          question([{ title: 'C' }], { title: { default: 'Second' } }),
        ],
      }),
      '0xorg'
    )

    expect(request).toMatchObject({
      title: { default: 'Process title' },
      description: { default: 'Process description' },
      questions: [
        {
          title: { default: 'First' },
          description: { default: 'Question description' },
          choices: [
            { title: { default: 'A' }, value: 0 },
            { title: { default: 'B' }, value: 1 },
          ],
        },
        { title: { default: 'Second' }, choices: [{ title: { default: 'C' }, value: 0 }] },
      ],
    })
    expect(request.questions).toHaveLength(2)
  })

  it('carries the per-choice extended info through the question metadata', () => {
    const request = votingProcessToCreateRequest(
      process({
        questions: [
          question([
            { title: 'Option 1', description: 'Why option 1', image: 'https://example.com/1.png' },
            { title: 'Option 2' },
          ]),
        ],
      }),
      '0xorg'
    )

    expect(request.questions[0].metadata).toEqual({
      choices: [
        { value: 0, description: 'Why option 1', image: 'https://example.com/1.png' },
        { value: 1, description: undefined, image: undefined },
      ],
    })
  })

  it('keeps the census weighting, credentials and two-factor fields, and question secrecy', () => {
    const request = votingProcessToCreateRequest(
      process({
        census: { weighted: true, authFields: ['memberNumber'], twoFaFields: ['email'] },
        questions: [question([{ title: 'A' }], { secretUntilTheEnd: true })],
      }),
      '0xorg'
    )

    expect(request.census).toMatchObject({ weighted: true, authFields: ['memberNumber'], twoFaFields: ['email'] })
    expect(request.questions[0].secretUntilTheEnd).toBe(true)
  })

  it('strips the anonymous flag when the option is disabled', () => {
    const request = votingProcessToCreateRequest(process({ census: { anonymous: true } }), '0xorg', true)

    expect(request.census?.anonymous).toBeUndefined()
  })

  it('keeps the anonymous flag when the option is not disabled', () => {
    const request = votingProcessToCreateRequest(process({ census: { anonymous: true } }), '0xorg', false)

    expect(request.census?.anonymous).toBe(true)
  })
})

describe('votingProcessToForm with disabled option', () => {
  it('forces anonymousVoting to false when the option is disabled, even for an anonymous draft', () => {
    const form = votingProcessToForm(process({ census: { anonymous: true } }), true)

    expect(form.anonymousVoting).toBe(false)
  })

  it('restores anonymousVoting normally when the option is not disabled', () => {
    const form = votingProcessToForm(process({ census: { anonymous: true } }), false)

    expect(form.anonymousVoting).toBe(true)
  })
})
