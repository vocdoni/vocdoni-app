import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { useEffect } from 'react'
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
  /** Values set after the first render, as a draft lands. */
  restore?: Partial<Pick<Process, 'oneByOne' | 'startPaused'>>
} & Partial<Pick<Process, 'oneByOne' | 'draftTogether' | 'draftQuestions' | 'showAllQuestions'>>

const QuestionsHarness = ({ questionCount, startPaused = false, onValues, restore, ...over }: HarnessProps) => {
  const methods = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      startPaused,
      ...over,
      questions: Array.from({ length: questionCount }, () => ({ ...defaultQuestion })),
    },
  })

  onValues?.(methods.watch(), methods.formState.isDirty)
  useEffect(() => {
    if (!restore) return
    for (const [name, value] of Object.entries(restore)) methods.setValue(name as 'oneByOne' | 'startPaused', value)
    // Once, like a draft's restore.
  }, [])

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
    const TITLE = 'How voters see the questions'
    const dialog = () => screen.getByRole('dialog', { name: TITLE })
    const group = (name: string) => within(dialog()).getByRole('radiogroup', { name })
    const OPENING = 'Who opens the questions?'
    const LAYOUT = 'How are the questions shown?'
    const VISIBILITY_PAUSED = "Do voters see questions that aren't open?"
    const VISIBILITY_CLOSED = 'If a question closes, do voters still see it?'
    const USUAL = /This is the usual setup/
    // What a voter-facing reader gets: the layers kept only for their room (`data-inactive`) are not part of it.
    const visibleText = (el: HTMLElement) => {
      const copy = el.cloneNode(true) as HTMLElement
      copy.querySelectorAll('[data-inactive]').forEach((node) => node.remove())
      return copy.textContent ?? ''
    }

    const rows = () =>
      screen
        .getAllByRole('term')
        .map(
          (term) =>
            [term.textContent, term.nextElementSibling?.textContent] as [string | null, string | null | undefined]
        )

    // The rows sit in a fold: the usual setup comes folded, any other opens unfolded.
    const unfold = async (user: ReturnType<typeof userEvent.setup>) => {
      const toggle = screen.getByRole('button', { name: /^How voters see the questions/ })
      if (toggle.getAttribute('aria-expanded') !== 'true') await user.click(toggle)
    }

    it('describes the card, folds the usual choices and sums them up in rows when unfolded', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} />, onFlag)

      expect(screen.getByRole('heading', { name: /^How voters see the questions/ })).toBeInTheDocument()
      expect(screen.getByText(/Choose when each question opens/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^How voters see the questions/ })).toHaveAttribute(
        'aria-expanded',
        'false'
      )
      expect(screen.queryAllByRole('term')).toHaveLength(0)

      await unfold(user)
      expect(rows()).toEqual([
        ['Questions open', 'When the vote starts'],
        ['Questions shown', 'All on one screen'],
        ['A question closed early', 'Hidden from voters'],
      ])
      expect(screen.getByText(USUAL)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
    })

    it('comes before the questions', () => {
      render(<QuestionsHarness questionCount={1} />, onFlag)

      const add = screen.getByRole('button', { name: 'Add question' })
      const card = screen.getByRole('heading', { name: /^How voters see the questions/ })
      expect(card.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('unfolds when a draft with other choices lands after the first render', async () => {
      render(<QuestionsHarness questionCount={1} restore={{ oneByOne: true, startPaused: true }} />, onFlag)

      await waitFor(() =>
        expect(screen.getByRole('button', { name: /^How voters see the questions/ })).toHaveAttribute(
          'aria-expanded',
          'true'
        )
      )
    })

    it('opens unfolded, following the choices, and drops the reassurance once they are not the usual ones', () => {
      render(<QuestionsHarness questionCount={1} oneByOne startPaused />, onFlag)

      expect(screen.getByRole('button', { name: /^How voters see the questions/ })).toHaveAttribute(
        'aria-expanded',
        'true'
      )
      expect(rows()).toEqual([
        ['Questions open', 'When I open them'],
        ['Questions shown', 'One per screen'],
        ["A question that isn't open", 'Hidden from voters'],
      ])
      expect(screen.queryByText(USUAL)).not.toBeInTheDocument()
    })

    it('has no row for the question it does not ask (one per screen, every question open)', () => {
      render(<QuestionsHarness questionCount={1} oneByOne />, onFlag)

      expect(rows().map(([label]) => label)).toEqual(['Questions open', 'Questions shown'])
    })

    it('asks who opens the questions first, then how they are shown, two options each, seeded from the form', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} oneByOne startPaused />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))

      const groups = within(dialog()).getAllByRole('radiogroup')
      expect(groups).toHaveLength(3)
      groups.forEach((el, index) => expect(el).toHaveAccessibleName([OPENING, LAYOUT, VISIBILITY_PAUSED][index]))
      for (const name of [OPENING, LAYOUT, VISIBILITY_PAUSED])
        expect(within(group(name)).getAllByRole('radio')).toHaveLength(2)
      expect(within(group(OPENING)).getByRole('radio', { name: 'I open them' })).toBeChecked()
      expect(within(group(LAYOUT)).getByRole('radio', { name: 'One per screen' })).toBeChecked()
      expect(within(group(VISIBILITY_PAUSED)).getByRole('radio', { name: 'No' })).toBeChecked()
    })

    it('explains the chosen segment of each question in one line, and follows the choice', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))

      expect(group(OPENING)).toHaveAccessibleDescription(/closes when the vote ends/)
      expect(group(LAYOUT)).toHaveAccessibleDescription(/vote on all of them at once/)
      await user.click(within(group(OPENING)).getByRole('radio', { name: 'I open them' }))
      expect(group(OPENING)).toHaveAccessibleDescription(/open and close them from the vote's page/)
    })

    // The third question is worded for what it changes; one per screen with every question open has none yet.
    it.each([
      [false, false, VISIBILITY_CLOSED],
      [false, true, VISIBILITY_PAUSED],
      [true, true, VISIBILITY_PAUSED],
    ])('asks the third question as it applies (oneByOne %s, startPaused %s)', async (oneByOne, startPaused, label) => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} oneByOne={oneByOne} startPaused={startPaused} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))

      expect(within(dialog()).getAllByRole('radiogroup')).toHaveLength(3)
      expect(group(label)).toBeInTheDocument()
    })

    it('does not ask the third question for one per screen with every question open, but keeps its room', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} oneByOne />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))

      expect(within(dialog()).getAllByRole('radiogroup')).toHaveLength(2)
      // Still laid out, invisible and out of the accessibility tree, so the dialog keeps its height.
      expect(dialog().querySelector('[data-inactive] [role="radiogroup"]')).not.toBeNull()
    })

    it('keeps the room of the wordings it is not showing, so choices never change the height', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))

      // The other segment's line, and the other variant's question, wait in place, hidden from assistive tech.
      const room = [...dialog().querySelectorAll('[data-inactive]')].map((node) => node.textContent)
      expect(room.some((text) => /closes when the vote ends/.test(text ?? ''))).toBe(false)
      expect(room.some((text) => /open and close them from the vote's page/.test(text ?? ''))).toBe(true)
      expect(room.some((text) => /Do voters see questions that aren't open\?/.test(text ?? ''))).toBe(true)
      expect(group(OPENING)).toHaveAccessibleDescription(/closes when the vote ends/)
    })

    // One text and schematic per combination. Questions voters do not see stay in the schematic, marked as hidden.
    // One per screen numbers its step by the question shown, hidden ones included.
    it.each([
      [true, false, false, /answer one question per screen and review/, 1, 0, 'Question 1 of 3'],
      [true, false, true, /answer one question per screen and review/, 1, 0, 'Question 1 of 3'],
      [false, false, false, /no longer see it/, 3, 1, null],
      [false, false, true, /it stays visible to voters/, 3, 0, null],
      [true, true, false, /questions you open, one per screen/, 1, 0, 'Question 3 of 4'],
      [true, true, true, /can browse every question, one per screen/, 1, 0, 'Question 3 of 4'],
      [false, true, false, /questions you open on one screen/, 4, 2, null],
      [false, true, true, /vote on the open ones/, 4, 0, null],
    ])(
      'shows what voters see (oneByOne %s, startPaused %s, showAllQuestions %s)',
      async (oneByOne, startPaused, showAllQuestions, text, questions, hidden, step) => {
        const user = userEvent.setup()
        render(<QuestionsHarness questionCount={1} />, onFlag)
        await user.click(screen.getByRole('button', { name: 'Change' }))

        await user.click(
          within(group(OPENING)).getByRole('radio', { name: startPaused ? 'I open them' : 'Automatically' })
        )
        await user.click(
          within(group(LAYOUT)).getByRole('radio', { name: oneByOne ? 'One per screen' : 'All on one screen' })
        )
        if (!oneByOne || startPaused) {
          await user.click(
            within(group(startPaused ? VISIBILITY_PAUSED : VISIBILITY_CLOSED)).getByRole('radio', {
              name: showAllQuestions ? 'Yes' : 'No',
            })
          )
        }

        // jsdom matches no breakpoint, so the preview is folded as on a phone.
        await user.click(within(dialog()).getByRole('button', { name: 'Show preview' }))
        expect(within(dialog()).getByRole('button', { name: 'Hide preview' })).toHaveAttribute('aria-expanded', 'true')
        const preview = within(dialog()).getByRole('region', { name: 'What voters see' })
        const shown = visibleText(preview)
        expect(shown).toMatch(text)
        expect(shown).toContain('An example with sample questions')
        // The schematic's question cards, not its "Question 1 of 3" step line.
        expect(shown.match(/Question \d(?! of)/g)).toHaveLength(questions)
        expect(shown.match(/Hidden from voters/g) ?? []).toHaveLength(hidden)
        expect(shown.match(/Question \d of \d/)?.[0] ?? null).toBe(step)
        expect(preview).not.toHaveAttribute('aria-live')
        expect(preview.querySelector('[aria-live]')).toBeNull()
      }
    )

    it('writes the three choices on save and gives the focus back to Change', async () => {
      const user = userEvent.setup()
      const onValues = vi.fn()
      render(<QuestionsHarness questionCount={1} onValues={onValues} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))
      await user.click(within(group(OPENING)).getByRole('radio', { name: 'I open them' }))
      await user.click(within(group(LAYOUT)).getByRole('radio', { name: 'One per screen' }))
      await user.click(within(group(VISIBILITY_PAUSED)).getByRole('radio', { name: 'Yes' }))
      await user.click(within(dialog()).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toHaveFocus())
      await unfold(user)
      expect(rows()).toEqual([
        ['Questions open', 'When I open them'],
        ['Questions shown', 'One per screen'],
        ["A question that isn't open", 'Visible to voters'],
      ])
      expect(onValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ oneByOne: true, startPaused: true, showAllQuestions: true }),
        true
      )
    })

    it('does not store a visibility choice it did not ask', async () => {
      const user = userEvent.setup()
      const onValues = vi.fn()
      render(<QuestionsHarness questionCount={1} oneByOne={false} onValues={onValues} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))
      await user.click(within(group(VISIBILITY_CLOSED)).getByRole('radio', { name: 'Yes' }))
      await user.click(within(group(LAYOUT)).getByRole('radio', { name: 'One per screen' }))
      await user.click(within(dialog()).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(onValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ oneByOne: true, startPaused: false, showAllQuestions: false }),
        true
      )
    })

    it.each(['Cancel', 'Escape'])('writes nothing on %s', async (how) => {
      const user = userEvent.setup()
      const onValues = vi.fn()
      render(<QuestionsHarness questionCount={1} onValues={onValues} />, onFlag)

      await user.click(screen.getByRole('button', { name: 'Change' }))
      await user.click(within(group(LAYOUT)).getByRole('radio', { name: 'One per screen' }))
      if (how === 'Cancel') await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
      else await user.keyboard('{Escape}')

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByText(USUAL)).toBeInTheDocument()
      expect(onValues).toHaveBeenLastCalledWith(expect.objectContaining({ oneByOne: false }), false)
      await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toHaveFocus())
    })

    it('hides the card when the flag is off', () => {
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(screen.queryByRole('heading', { name: /^How voters see the questions/ })).not.toBeInTheDocument()
    })

    it.each([
      ['started paused', { startPaused: true }],
      ['stored together', { draftTogether: true }],
      ['carrying which questions voters see', { draftQuestions: true, showAllQuestions: true }],
    ])('keeps a draft %s read-only when the flag is off', (_case, over) => {
      render(<QuestionsHarness questionCount={1} {...over} />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(screen.getByRole('heading', { name: /^How voters see the questions/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
      expect(screen.getByText(/can't change them here/)).toBeInTheDocument()
      expect(screen.queryByText(USUAL)).not.toBeInTheDocument()
    })
  })
})
