import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { MaxQuestionsPerProcess } from '~constants'
import { render, screen, waitFor, within } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process } from '../common'
import { Questions } from './index'

vi.mock('@dnd-kit/sortable', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('@dnd-kit/sortable')
  return {
    ...actual,
    useSortable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      transition: undefined,
      isDragging: false,
    }),
  }
})

vi.mock('~components/Editor', () => ({
  default: () => <div data-testid='editor' />,
}))

vi.mock('~components/Layout/Uploader', () => ({
  ImageUploader: () => <div data-testid='image-uploader' />,
}))

type HarnessProps = {
  questionCount: number
  startPaused?: boolean
  /** Called on every render with the form's values and whether it is dirty. */
  onValues?: (values: Process, dirty: boolean) => void
} & Partial<Pick<Process, 'oneByOne' | 'draftTogether' | 'draftQuestions' | 'showAllQuestions'>>

const QuestionsHarness = ({ questionCount, startPaused = false, onValues, ...over }: HarnessProps) => {
  const methods = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      startPaused,
      ...over,
      questions: Array.from({ length: questionCount }, () => ({ ...defaultQuestion })),
    },
  })

  onValues?.(methods.watch(), methods.formState.isDirty)

  return (
    <FormProvider {...methods}>
      <Questions />
    </FormProvider>
  )
}

describe('Questions', () => {
  it('adds a question while under the limit', async () => {
    const user = userEvent.setup()
    render(<QuestionsHarness questionCount={1} />)

    await user.click(screen.getByRole('button', { name: 'Add question' }))

    expect(screen.getAllByText('Single choice')).toHaveLength(2)
    expect(screen.queryByText(/at most/)).not.toBeInTheDocument()
  })

  it('disables adding a question at the maximum and says why', () => {
    render(<QuestionsHarness questionCount={MaxQuestionsPerProcess} />)

    expect(screen.getByRole('button', { name: 'Add question' })).toBeDisabled()
    expect(screen.getByText(/at most 15 questions/)).toBeInTheDocument()
  })

  describe('the voter layout card', () => {
    const onFlag = { appEnv: { QUESTION_BY_QUESTION: true } }
    const lines = () => screen.getAllByText(/^(Questions|Opening|Visible to voters): /).map((line) => line.textContent)
    const dialog = () => screen.getByRole('dialog', { name: 'How voters answer' })
    const group = (name: string) => within(dialog()).getByRole('radiogroup', { name })
    const LAYOUT = 'How do voters see the questions?'
    const OPENING = 'When do questions open?'
    const VISIBILITY = 'Which questions do voters see?'

    it('sums up the defaults of a new vote and offers to edit them', () => {
      render(<QuestionsHarness questionCount={1} />, onFlag)

      expect(screen.getByRole('heading', { name: 'How voters answer' })).toBeInTheDocument()
      expect(lines()).toEqual([
        'Questions: all on one screen',
        'Opening: when the vote starts',
        'Visible to voters: only the open questions',
      ])
      expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    })

    it('asks three questions, two options each, seeded from the form', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} oneByOne startPaused />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Edit' }))

      for (const name of [LAYOUT, OPENING, VISIBILITY])
        expect(within(group(name)).getAllByRole('radio')).toHaveLength(2)
      expect(within(group(LAYOUT)).getByRole('radio', { name: /One per screen/ })).toBeChecked()
      expect(within(group(OPENING)).getByRole('radio', { name: /I open them/ })).toBeChecked()
      expect(within(group(VISIBILITY)).getByRole('radio', { name: /Only the open ones/ })).toBeChecked()
    })

    // One text and schematic per combination; question by question with every question shown reads as one per screen
    // for now. One per screen numbers its step by the question shown, hidden ones included (gate F5).
    it.each([
      [true, false, false, /answer one question per screen and review/, 1, 'Question 1 of 3'],
      [true, false, true, /answer one question per screen and review/, 1, 'Question 1 of 3'],
      [false, false, false, /no longer see it/, 2, null],
      [false, false, true, /it stays visible to voters/, 3, null],
      [true, true, false, /questions you open, one per screen/, 1, 'Question 3 of 4'],
      [true, true, true, /can browse every question, one per screen/, 1, 'Question 3 of 4'],
      [false, true, false, /questions you open on one screen/, 2, null],
      [false, true, true, /vote on the open ones/, 4, null],
    ])(
      'shows what voters see (oneByOne %s, startPaused %s, showAllQuestions %s)',
      async (oneByOne, startPaused, showAllQuestions, text, questions, step) => {
        const user = userEvent.setup()
        render(<QuestionsHarness questionCount={1} />, onFlag)
        await user.click(screen.getByRole('button', { name: 'Edit' }))

        await user.click(within(group(LAYOUT)).getByRole('radio', { name: oneByOne ? /One per screen/ : /All on one/ }))
        await user.click(
          within(group(OPENING)).getByRole('radio', { name: startPaused ? /I open them/ : /When the vote starts/ })
        )
        await user.click(
          within(group(VISIBILITY)).getByRole('radio', { name: showAllQuestions ? /^All/ : /Only the open ones/ })
        )

        // jsdom matches no breakpoint, so the preview is folded as on a phone.
        await user.click(within(dialog()).getByRole('button', { name: 'Show preview' }))
        expect(within(dialog()).getByRole('button', { name: 'Hide preview' })).toHaveAttribute('aria-expanded', 'true')
        const preview = within(dialog()).getByRole('region', { name: 'What voters see' })
        expect(preview).toHaveTextContent(text)
        // The schematic's question cards, not its "Question 1 of 3" step line.
        expect(preview.textContent?.match(/Question \d(?! of)/g)).toHaveLength(questions)
        expect(preview.textContent?.match(/Question \d of \d/)?.[0] ?? null).toBe(step)
        expect(preview).not.toHaveAttribute('aria-live')
        expect(preview.querySelector('[aria-live]')).toBeNull()
      }
    )

    it('writes the three choices on save and gives the focus back to Edit', async () => {
      const user = userEvent.setup()
      const onValues = vi.fn()
      render(<QuestionsHarness questionCount={1} onValues={onValues} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Edit' }))
      await user.click(within(group(LAYOUT)).getByRole('radio', { name: /One per screen/ }))
      await user.click(within(group(OPENING)).getByRole('radio', { name: /I open them/ }))
      await user.click(within(group(VISIBILITY)).getByRole('radio', { name: /^All/ }))
      await user.click(within(dialog()).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(lines()).toEqual([
        'Questions: one per screen',
        'Opening: you open them',
        'Visible to voters: every question',
      ])
      expect(onValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ oneByOne: true, startPaused: true, showAllQuestions: true }),
        true
      )
      await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus())
    })

    it.each(['Cancel', 'Escape'])('writes nothing on %s', async (how) => {
      const user = userEvent.setup()
      const onValues = vi.fn()
      render(<QuestionsHarness questionCount={1} onValues={onValues} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Edit' }))
      await user.click(within(group(LAYOUT)).getByRole('radio', { name: /One per screen/ }))
      if (how === 'Cancel') await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
      else await user.keyboard('{Escape}')

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(lines()[0]).toBe('Questions: all on one screen')
      expect(onValues).toHaveBeenLastCalledWith(expect.objectContaining({ oneByOne: false }), false)
      await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus())
    })

    it('hides the card when the flag is off', () => {
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(screen.queryByRole('heading', { name: 'How voters answer' })).not.toBeInTheDocument()
    })

    it.each([
      ['started paused', { startPaused: true }],
      ['stored together', { draftTogether: true }],
      ['carrying which questions voters see', { draftQuestions: true, showAllQuestions: true }],
    ])('keeps a draft %s read-only when the flag is off', (_case, over) => {
      render(<QuestionsHarness questionCount={1} {...over} />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(lines()).toHaveLength(3)
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
      expect(screen.getByText(/can't change them here/)).toBeInTheDocument()
    })
  })
})
