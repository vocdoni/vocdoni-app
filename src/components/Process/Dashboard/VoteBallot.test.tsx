import type { VotingProcessResponse } from '@vocdoni/api-types'
import type { MetadataEditOutcome, ProcessMetadata, ProcessMetadataEdit } from '~queries/process-metadata'
import { useState } from 'react'
import {
  act,
  createTestMemoryRouter,
  fireEvent,
  render,
  screen,
  TestRouterProvider,
  waitFor,
  within,
} from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { VoteBallot } from './VoteBallot'

let canManage = true
let currentElection: VotingProcessResponse
const cloneAsDraft = vi.fn()

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock() }
})
vi.mock('~queries/process-end-date', () => ({ useProcessEarlyEndDate: () => ({ data: null }) }))
vi.mock('~components/Actions/ActionsContext', async () => {
  const { deriveVoteState } = await import('~utils/vote-state')
  return {
    useActions: () => {
      const now = new Date()
      return {
        canManage,
        now,
        state: deriveVoteState(currentElection, now),
        votePause: { isHeld: false, heldQuestionIds: [] },
      }
    },
  }
})
const save = vi.fn()
let editState: { pending: boolean; outcome?: MetadataEditOutcome } = { pending: false }
let stored: ProcessMetadata
let fresh = true
let history: ProcessMetadataEdit[] = []
vi.mock('~queries/process-metadata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~queries/process-metadata')>()
  return {
    ...actual,
    useProcessMetadata: () => ({ data: stored, isError: false, isFetchedAfterMount: fresh }),
    useProcessMetadataEdit: () => ({ save, ...editState, reset: vi.fn() }),
    useProcessMetadataHistory: () => ({ data: history }),
  }
})
const bearedFetch = vi.fn()
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ bearedFetch }) }))
vi.mock('./use-clone-as-draft', () => ({ useCloneAsDraft: () => ({ cloneAsDraft, isCloning: false }) }))

const PROTOCOL = {
  maxCount: 1,
  maxValue: 2,
  maxVoteOverwrites: 0,
  costExponent: 1,
  uniqueValues: false,
  maxTotalCost: 0,
  costFromWeight: false,
}

const choices = (...labels: string[]) => labels.map((label, value) => ({ title: { default: label }, value }))

const QUESTIONS = [
  {
    id: 'q1',
    title: { default: 'Do you approve the accounts?' },
    choices: choices('Yes', 'No', 'Abstain'),
    ballotProtocol: PROTOCOL,
    type: 'singlechoice',
    status: 'ONGOING',
  },
  {
    id: 'q2',
    title: { default: 'Share 10 points' },
    choices: choices('Culture', 'Sports'),
    ballotProtocol: { ...PROTOCOL, maxCount: 2, maxValue: 0, maxTotalCost: 10 },
    type: 'budget-based',
    status: 'ONGOING',
  },
]

const createProcess = (overrides: Record<string, unknown> = {}) =>
  ({
    id: '0xabc',
    orgAddress: '0xorg',
    title: { default: 'General assembly' },
    description: { default: 'We vote on the four items of the agenda.' },
    startDate: '2026-01-01T10:00:00Z',
    endDate: '2099-01-02T10:00:00Z',
    published: true,
    census: { size: 312, anonymous: false },
    questions: QUESTIONS,
    ...overrides,
  }) as unknown as VotingProcessResponse

const showElection = (election: VotingProcessResponse) => {
  currentElection = election
  setReactProvidersMock({ useElection: () => ({ election, results: null }) })
}

let redraw = () => {}
// Redraws in place, as the page does when its data changes.
const Page = () => {
  const [, force] = useState(0)
  redraw = () => act(() => force((count) => count + 1))
  return <VoteBallot />
}

const renderBallot = (election: VotingProcessResponse) => {
  showElection(election)
  // A data router: the edit form blocks the navigation that would lose its changes.
  const router = createTestMemoryRouter(
    [
      { path: '/ballot', element: <Page /> },
      { path: '/manage', element: <p>Manage page</p> },
    ],
    { initialEntries: ['/ballot'] }
  )
  render(<TestRouterProvider router={router} />)
  return { router }
}

const STORED: ProcessMetadata = {
  title: { default: 'General assembly' },
  description: { default: 'We vote on the four items of the agenda.' },
  questions: [
    {
      title: { default: 'Do you approve the accounts?' },
      choices: ['Yes', 'No', 'Abstain'].map((t) => ({ title: { default: t } })),
    },
    { title: { default: 'Share 10 points' }, choices: ['Culture', 'Sports'].map((t) => ({ title: { default: t } })) },
  ],
}

beforeEach(() => {
  canManage = true
  cloneAsDraft.mockClear()
  save.mockReset()
  editState = { pending: false }
  stored = STORED
  fresh = true
  history = []
})

describe('VoteBallot', () => {
  it('shows the intro text and each question with its rule and options', () => {
    renderBallot(createProcess())

    expect(screen.getByRole('heading', { name: 'What voters see' })).toBeInTheDocument()
    expect(screen.getByText('2 questions, all at once')).toBeInTheDocument()
    expect(screen.getByText('We vote on the four items of the agenda.')).toBeInTheDocument()

    const first = screen.getByRole('list', { name: 'Options of question 1' })
    expect(
      within(first)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Yes', 'No', 'Abstain'])
    expect(screen.getByText('Pick one option.')).toBeInTheDocument()
    expect(screen.getByText('One option')).toBeInTheDocument()

    // A points box shows its empty amount before each option.
    const second = screen.getByRole('list', { name: 'Options of question 2' })
    expect(
      within(second)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['0Culture', '0Sports'])
    expect(screen.getByText('10 points per person')).toBeInTheDocument()
  })

  it("renders a question's own text under its title as markdown, as voters read it", () => {
    const described = {
      ...QUESTIONS[0],
      description: { default: 'See **article 4** of the [statutes](https://example.org).' },
    }
    renderBallot(createProcess({ questions: [described] }))

    expect(screen.getByText('article 4').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: 'statutes' })).toHaveAttribute('href', 'https://example.org')
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument()
  })

  it('opens the public page as a voter', () => {
    renderBallot(createProcess())

    expect(screen.getByRole('link', { name: /Show as voter/ })).toHaveAttribute('target', '_blank')
  })

  it('says there is no intro text, and links the live video without its scheme', () => {
    renderBallot(createProcess({ description: { default: '' }, streamUri: 'https://video.example.org/live' }))

    const intro = screen.getByRole('region', { name: 'Vote description' })
    expect(within(intro).getByText('No text.')).toBeInTheDocument()
    expect(within(intro).getByRole('link', { name: 'video.example.org/live' })).toHaveAttribute(
      'href',
      'https://video.example.org/live'
    )
  })

  it("shows an option's image and description", () => {
    const [yes, ...rest] = QUESTIONS[0].choices
    const described = { ...yes, meta: { description: 'As the board proposes', image: 'https://img.example.org/a.png' } }
    renderBallot(createProcess({ questions: [{ ...QUESTIONS[0], choices: [described, ...rest] }] }))

    const [first, second] = within(screen.getByRole('list', { name: 'Options of question 1' })).getAllByRole('listitem')
    expect(within(first).getByText('As the board proposes')).toBeInTheDocument()
    expect(first.querySelector('img')).toHaveAttribute('src', 'https://img.example.org/a.png')
    expect(second.querySelector('img')).toBeNull()
  })

  it('says how voting works: questions, how they are voted, vote overwrite and results', () => {
    renderBallot(createProcess())

    const facts = screen.getByRole('region', { name: 'How voting works' })
    const labels = within(facts)
      .getAllByRole('term')
      .map((term) => term.textContent)
    expect(labels).toEqual(['Questions', 'How they are voted', 'Vote overwrite', 'Results'])
    expect(within(facts).getByText('2')).toBeInTheDocument()
    expect(within(facts).getByText('All at once, on one screen')).toBeInTheDocument()
    expect(within(facts).getByText('Disabled')).toBeInTheDocument()
  })

  it('names the question-by-question mode', () => {
    renderBallot(createProcess({ initialStatus: 'PAUSED' }))

    expect(screen.getByText('2 questions, question by question')).toBeInTheDocument()
    expect(screen.getByText('Question by question, as they open')).toBeInTheDocument()
  })

  it('names the question-by-question mode of a vote whose open set shows together', () => {
    const layout = { voterLayout: 'together' }
    renderBallot(
      createProcess({
        initialStatus: 'PAUSED',
        questions: QUESTIONS.map((question) => ({ ...question, metadata: layout })),
      })
    )

    expect(screen.getByText('As they open, together on one screen')).toBeInTheDocument()
    expect(screen.queryByText('Question by question, as they open')).not.toBeInTheDocument()
    // The count does not say question by question beside a mode that says otherwise.
    expect(screen.getByText('2 questions')).toBeInTheDocument()
    expect(screen.queryByText(/question by question/)).not.toBeInTheDocument()
  })

  it.each([
    [undefined, {}, 'All at once, on one screen'],
    [undefined, { voterLayout: 'together' }, 'All at once, on one screen'],
    // A stored questions choice is ignored: every question shows to voters.
    [undefined, { voterLayout: 'together', voterQuestions: 'all' }, 'All at once, on one screen'],
    [undefined, { voterLayout: 'oneByOne', voterQuestions: 'all' }, 'All at once, one question per screen'],
    ['PAUSED', {}, 'Question by question, as they open'],
    ['PAUSED', { voterQuestions: 'all' }, 'Question by question, as they open'],
    ['PAUSED', { voterLayout: 'together' }, 'As they open, together on one screen'],
    ['PAUSED', { voterLayout: 'together', voterQuestions: 'open' }, 'As they open, together on one screen'],
  ])('names how a vote is voted (initialStatus %s, metadata %j)', (initialStatus, metadata, line) => {
    renderBallot(
      createProcess({
        ...(initialStatus ? { initialStatus } : {}),
        questions: QUESTIONS.map((question) => ({ ...question, metadata })),
      } as never)
    )

    const facts = screen.getByRole('region', { name: 'How voting works' })
    expect(within(facts).getByText(line)).toBeInTheDocument()
  })

  it('says the ballot is fixed and lets a manager cancel and duplicate a live vote', () => {
    renderBallot(createProcess())

    // Published before its texts could change: no committed metadata hash.
    expect(screen.getByText('This vote does not allow text changes')).toBeInTheDocument()
    expect(screen.getByText(/^Since the vote opened/)).toBeInTheDocument()
    expect(screen.getByText('Cancel the vote and duplicate it to correct it.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(cloneAsDraft).toHaveBeenCalledWith(expect.objectContaining({ id: '0xabc' }))
  })

  it('says it is fixed since it was published before the start', () => {
    renderBallot(createProcess({ startDate: '2099-01-01T10:00:00Z' }))

    expect(screen.getByText(/^Since the vote was published/)).toBeInTheDocument()
  })

  it('offers only to duplicate a vote that can no longer be canceled', () => {
    renderBallot(createProcess({ questions: QUESTIONS.map((question) => ({ ...question, status: 'RESULTS' })) }))

    expect(screen.getByText('Duplicate it to correct it in a new vote.')).toBeInTheDocument()
    expect(screen.queryByText(/^Cancel the vote/)).not.toBeInTheDocument()
  })

  it('shows no fix to someone who cannot manage the vote', () => {
    canManage = false
    renderBallot(createProcess())

    expect(screen.queryByText('Spotted a mistake?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Duplicate' })).not.toBeInTheDocument()
  })

  it('lists a legacy question with no ballot type as plain options, without a rule', () => {
    renderBallot(
      createProcess({
        questions: [
          { id: 'q1', title: { default: 'Old question' }, choices: choices('A', 'B'), type: '', status: 'RESULTS' },
        ],
      })
    )

    expect(screen.getByRole('heading', { name: 'Old question' })).toBeInTheDocument()
    const options = screen.getByRole('list', { name: 'Options of question 1' })
    expect(
      within(options)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['A', 'B'])
    expect(screen.queryByText('One option')).not.toBeInTheDocument()
  })

  describe('editing the texts', () => {
    const editable = (overrides: Record<string, unknown> = {}) =>
      createProcess({ commitMetadataHash: true, ...overrides })
    const openEditor = () => fireEvent.click(screen.getByRole('button', { name: 'Edit the texts' }))
    const openQuestion = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name, expanded: false }))

    it('offers a manager to correct the texts, and to duplicate the vote to change questions or options', () => {
      renderBallot(editable())

      expect(screen.getByText('You can correct the texts')).toBeInTheDocument()
      expect(screen.getByText('Need to change questions or options?')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Edit the texts' })).toBeEnabled()
    })

    const openPictured = () => {
      const [{ choices, ...first }, ...questions] = STORED.questions
      const pictured = { ...choices[0], meta: { image: 'https://img.example.org/a.png' } }
      stored = { ...STORED, questions: [{ ...first, choices: [pictured, ...choices.slice(1)] }, ...questions] }
      renderBallot(editable())
      openEditor()
      // Only the option that has an image can change it.
      const button = screen.getByRole('button', { name: /^Change the image/ })
      const input = button.closest('li')?.querySelector('input[type="file"]') as HTMLInputElement
      return (file: File) => fireEvent.change(input, { target: { files: [file] } })
    }

    it('replaces an image, tries again after a failed upload, and undoes it', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      bearedFetch.mockRejectedValueOnce(new Error('offline'))
      const pick = openPictured()
      pick(new File(['x'], 'b.png', { type: 'image/png' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The new image could not be uploaded. The previous one is kept.'
      )

      bearedFetch.mockResolvedValueOnce({ urls: ['https://img.example.org/b.png'] })
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByText('New image')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText('1 text changed')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Undo: Question 1 · option 1 · image' }))
      await waitFor(() => expect(screen.queryByText('New image')).not.toBeInTheDocument())
      log.mockRestore()
    })

    it('says under the option why a new image was refused, and changes nothing', async () => {
      const pick = openPictured()
      pick(new File(['%PDF'], 'minutes.pdf', { type: 'application/pdf' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Only JPG or PNG images are accepted. The previous one is kept.'
      )
      expect(screen.queryByText('New image')).not.toBeInTheDocument()
    })

    it('opens one question at a time, and says on a folded one how many changes it has', async () => {
      renderBallot(editable())
      openEditor()

      expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Question 2 · title' })).not.toBeInTheDocument()
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 1 · title' }), { target: { value: 'Accounts?' } })
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 1 · option 1' }), { target: { value: 'Yep' } })

      openQuestion(/Share 10 points/)
      expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toHaveFocus()
      expect(screen.getByRole('button', { name: /Accounts\?.*2 changes/ })).toBeInTheDocument()

      openQuestion(/Accounts\?/)
      expect(screen.getByRole('textbox', { name: 'Question 1 · option 1' })).toHaveValue('Yep')
    })

    it('adds a context to a question published without one', async () => {
      renderBallot(editable())
      openEditor()

      fireEvent.click(screen.getByRole('button', { name: 'Add context for voters' }))
      const field = screen.getByRole('textbox', { name: 'Question 1 · context' })
      expect(field).toHaveFocus()
      fireEvent.change(field, { target: { value: 'The board presents them.' } })
      expect(await screen.findByText('1 text changed')).toBeInTheDocument()
    })

    it('lists the published edits, latest first, with who made them and how many texts', () => {
      history = [
        { at: '2026-03-09T09:00:00Z', by: { email: 'ops@example.org' }, changes: 1, elections: 1 },
        {
          at: '2026-03-10T10:40:00Z',
          by: { name: 'Marta Soler', email: 'marta@example.org' },
          changes: 6,
          elections: 2,
        },
      ]
      renderBallot(editable())

      const card = screen.getByTestId('ballot-edit-history')
      expect(within(card).getByText('Text changes')).toBeInTheDocument()
      expect(
        within(card)
          .getAllByRole('listitem')
          .map((item) => item.lastChild?.textContent)
      ).toEqual(['Marta Soler · 6 texts', 'ops@example.org · 1 text'])
      expect(within(card).getByText("They are listed in the vote's report.")).toBeInTheDocument()
    })

    it('shows no edit history before the first edit', () => {
      renderBallot(editable())
      expect(screen.queryByTestId('ballot-edit-history')).not.toBeInTheDocument()
    })

    it('tells someone who cannot manage the vote that they cannot correct it', () => {
      canManage = false
      renderBallot(editable())

      expect(screen.getByText('You cannot correct the texts')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit the texts' })).not.toBeInTheDocument()
    })

    it('keeps a closed vote locked', () => {
      renderBallot(editable({ questions: QUESTIONS.map((question) => ({ ...question, status: 'RESULTS' })) }))

      expect(screen.getByText('The ballot can no longer be changed')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit the texts' })).not.toBeInTheDocument()
    })

    it('lists each change, undoes one, and saves the reviewed texts', async () => {
      renderBallot(editable())
      openEditor()

      const title = screen.getByRole('textbox', { name: 'Vote title' })
      fireEvent.change(title, { target: { value: 'General assembly 2026' } })
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 1 · option 2' }), { target: { value: 'Nope' } })
      const changes = screen.getByRole('region', { name: /Changes/ })
      await waitFor(() =>
        expect(
          within(changes)
            .getAllByRole('listitem')
            .map((item) => item.textContent)
        ).toEqual(['Vote title', 'Question 1 · option 2'])
      )
      expect(screen.getByText('2 texts changed')).toBeInTheDocument()

      // Undo puts the stored text back.
      fireEvent.click(screen.getByRole('button', { name: 'Undo: Question 1 · option 2' }))
      await waitFor(() => expect(screen.getByText('1 text changed')).toBeInTheDocument())

      fireEvent.click(screen.getByRole('button', { name: 'Review and save' }))
      const dialog = await screen.findByRole('dialog', { name: 'Review the changes' })
      expect(within(dialog).getByText('General assembly')).toBeInTheDocument()
      expect(within(dialog).getByText('General assembly 2026')).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save the changes' }))

      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      const sent = save.mock.calls[0][0] as ProcessMetadata
      expect(sent.title).toEqual({ default: 'General assembly 2026' })
      expect(sent.questions[0].choices[1].title).toEqual({ default: 'No' })
      expect(sent.questions[0].choices[1]).not.toHaveProperty('meta')
    })

    it('adds a description to an option published without one', async () => {
      renderBallot(editable())
      openEditor()

      const field = screen.getByRole('textbox', { name: 'Question 1 · option 2 · description' })
      expect(field).toHaveValue('')
      fireEvent.change(field, { target: { value: 'The accounts go back to the board.' } })

      fireEvent.click(await screen.findByRole('button', { name: 'Review and save' }))
      const dialog = await screen.findByRole('dialog', { name: 'Review the changes' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save the changes' }))

      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      const { choices } = (save.mock.calls[0][0] as ProcessMetadata).questions[0]
      expect(choices[1].meta).toEqual({ description: 'The accounts go back to the board.' })
      expect(choices[0]).not.toHaveProperty('meta')
    })

    it('says what an empty description is for, and prints no label over a written one', () => {
      const [{ choices, ...first }, ...questions] = STORED.questions
      const described = { ...choices[0], meta: { description: 'As the board presented them.' } }
      stored = { ...STORED, questions: [{ ...first, choices: [described, ...choices.slice(1)] }, ...questions] }
      renderBallot(editable())
      openEditor()

      const options = screen.getByRole('list', { name: 'Options of question 1' })
      expect(within(options).queryByText('Description')).not.toBeInTheDocument()
      const empty = within(options).getByRole('textbox', { name: 'Question 1 · option 2 · description' })
      expect(empty).toHaveValue('')
      expect(empty).toHaveAttribute('placeholder', 'Description (optional)')
      expect(within(options).getByRole('textbox', { name: 'Question 1 · option 1 · description' })).toHaveValue(
        'As the board presented them.'
      )
    })

    it('does not review a title left empty', async () => {
      renderBallot(editable())
      openEditor()

      openQuestion(/Share 10 points/)
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 2 · title' }), { target: { value: ' ' } })
      openQuestion(/Do you approve/)
      expect(await screen.findByRole('button', { name: /A text is needed\./ })).toBeInTheDocument()

      // It opens the question that lacks it.
      fireEvent.click(screen.getByRole('button', { name: 'Review and save' }))
      expect(await screen.findByText('A text is needed.')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Question 2 · title' })).toHaveFocus())
      expect(screen.queryByRole('dialog', { name: 'Review the changes' })).not.toBeInTheDocument()
    })

    it('edits each language of a multi-language vote and saves them together', async () => {
      stored = {
        ...STORED,
        title: { default: 'General assembly', ca: 'Assemblea general' },
        questions: STORED.questions.map((question) => ({
          ...question,
          title: { ...question.title, ca: `${question.title.default} (ca)` },
        })),
      }
      renderBallot(editable())
      openEditor()

      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), {
        target: { value: 'General assembly 2026' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Catalan' }))
      const title = screen.getByRole('textbox', { name: 'Vote title' })
      expect(title).toHaveValue('Assemblea general')
      fireEvent.change(title, { target: { value: 'Assemblea general 2026' } })

      const changes = screen.getByRole('region', { name: /Changes/ })
      await waitFor(() =>
        expect(
          within(changes)
            .getAllByRole('listitem')
            .map((item) => item.textContent)
        ).toEqual(['Vote title · Main language', 'Vote title · Catalan'])
      )

      fireEvent.click(screen.getByRole('button', { name: 'Review and save' }))
      const dialog = await screen.findByRole('dialog', { name: 'Review the changes' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save the changes' }))
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      const sent = save.mock.calls[0][0] as ProcessMetadata
      expect(sent.title).toEqual({ default: 'General assembly 2026', ca: 'Assemblea general 2026' })
      expect(sent.questions[0].title).toBe(stored.questions[0].title)
    })

    it('keeps the texts of a closed question as they are', () => {
      renderBallot(editable({ questions: [QUESTIONS[0], { ...QUESTIONS[1], status: 'ENDED' }] }))
      openEditor()

      expect(screen.getByRole('textbox', { name: 'Question 1 · title' })).toBeEnabled()
      expect(screen.queryByRole('textbox', { name: /^Question 2/ })).not.toBeInTheDocument()
      expect(
        screen.getByRole('heading', { name: /Share 10 points.*Question closed\. It can no longer be changed\./ })
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Share 10 points/ })).not.toBeInTheDocument()
    })

    it('waits for the stored texts to be read again before it opens the form', () => {
      fresh = false
      renderBallot(editable())
      openEditor()
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

      stored = { ...STORED, title: { default: 'General assembly 2028' } }
      fresh = true
      redraw()
      expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveValue('General assembly 2028')
    })

    it('follows a newer read of the texts, and keeps the changed ones', async () => {
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 1 · title' }), { target: { value: 'My title' } })

      stored = {
        ...STORED,
        title: { default: 'General assembly 2028' },
        questions: STORED.questions.map((question) => ({ ...question, title: { default: 'Reworded' } })),
      }
      redraw()
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveValue('General assembly 2028')
      )
      expect(screen.getByRole('textbox', { name: 'Question 1 · title' })).toHaveValue('My title')
      expect(screen.getByText('1 text changed')).toBeInTheDocument()
      // Also in a question that has not been opened.
      openQuestion(/Reworded/)
      expect(screen.getByRole('textbox', { name: 'Question 2 · title' })).toHaveValue('Reworded')
    })

    it('opens again with the texts of a save that failed', async () => {
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: 'Assembly' } })
      fireEvent.click(await screen.findByRole('button', { name: 'Review and save' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Save the changes' }))
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))

      editState = { pending: false, outcome: { ok: false, kind: 'failed', retryable: true } }
      redraw()
      openEditor()
      expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveValue('Assembly')
      expect(await screen.findByText('1 text changed')).toBeInTheDocument()
    })

    it('drops the changes of a question that closes meanwhile, and keeps the rest', async () => {
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: 'Assembly' } })
      openQuestion(/Share 10 points/)
      fireEvent.change(screen.getByRole('textbox', { name: 'Question 2 · title' }), { target: { value: 'My title' } })
      expect(await screen.findByText('2 texts changed')).toBeInTheDocument()

      showElection(editable({ questions: [QUESTIONS[0], { ...QUESTIONS[1], status: 'ENDED' }] }))
      redraw()
      expect(
        await screen.findByText('Question 2 has closed. The changes you had made to it were discarded.')
      ).toBeInTheDocument()
      expect(screen.getByText('1 text changed')).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveValue('Assembly')
      expect(screen.getByRole('textbox', { name: 'Question 1 · title' })).toBeInTheDocument()
    })

    it.each([
      ['RESULTS', 'The vote has ended. The unsaved changes were discarded.'],
      ['CANCELED', 'The vote was canceled. The unsaved changes were discarded.'],
    ])('closes the form of a vote that is now %s, and says the changes are gone', async (status, notice) => {
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: 'Assembly' } })
      await screen.findByText('1 text changed')

      showElection(editable({ questions: QUESTIONS.map((question) => ({ ...question, status })) }))
      redraw()
      expect(await screen.findByText(notice)).toBeInTheDocument()
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('goes to a title emptied in the main language from another one', async () => {
      stored = { ...STORED, title: { default: 'General assembly', ca: 'Assemblea general' } }
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: '' } })
      fireEvent.click(screen.getByRole('button', { name: 'Catalan' }))
      fireEvent.click(screen.getByRole('button', { name: 'Review and save' }))

      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveFocus())
      expect(screen.getByRole('textbox', { name: 'Vote title' })).toHaveValue('')
      expect(screen.getByText('A text is needed.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Review the changes' })).not.toBeInTheDocument()
    })

    it('asks before it discards the changes, and keeps them otherwise', async () => {
      renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: 'Assembly' } })
      fireEvent.click(await screen.findByRole('button', { name: 'Discard the changes' }))

      let dialog = await screen.findByRole('dialog', { name: 'Discard the change?' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
      expect(screen.getByRole('textbox', { name: 'Vote title', hidden: true })).toHaveValue('Assembly')

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Discard the changes' }))
      dialog = await screen.findByRole('dialog', { name: 'Discard the change?' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Discard it' }))
      await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument())
      expect(save).not.toHaveBeenCalled()
    })

    it('asks before another page would lose the changes', async () => {
      const { router } = renderBallot(editable())
      openEditor()
      fireEvent.change(screen.getByRole('textbox', { name: 'Vote title' }), { target: { value: 'Assembly' } })
      await screen.findByText('1 text changed')

      await act(() => router.navigate('/manage'))
      const dialog = await screen.findByRole('dialog', { name: 'Discard the change?' })
      expect(router.state.location.pathname).toBe('/ballot')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Discard it' }))
      expect(await screen.findByText('Manage page')).toBeInTheDocument()
    })

    it('closes an untouched form without asking', () => {
      renderBallot(editable())
      openEditor()
      expect(screen.getByRole('button', { name: 'Review and save' })).toBeDisabled()
      fireEvent.click(screen.getByRole('button', { name: 'Close editing' }))
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('says while it saves that voters still see the previous texts', () => {
      editState = { pending: true }
      renderBallot(editable())

      expect(screen.getByText(/meanwhile voters see the previous texts/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Edit the texts' })).toBeDisabled()
    })

    it('says the texts are saved', () => {
      editState = { pending: false, outcome: { ok: true, changed: true } }
      renderBallot(editable())

      expect(screen.getByText('Changes saved. Voters now see the new texts.')).toBeInTheDocument()
    })

    it('names the question that kept its texts after a partial failure', () => {
      editState = {
        pending: false,
        outcome: { ok: false, kind: 'partial', retryable: true, failedQuestionIds: ['q2'] },
      }
      renderBallot(editable())

      expect(screen.getByText('The changes of question 2 could not be saved.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    })
  })
})
