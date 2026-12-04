import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { MaxQuestionsPerProcess } from '~constants'
import { render, screen } from '~src/test-utils'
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

type HarnessProps = { questionCount: number; startPaused?: boolean } & Partial<
  Pick<Process, 'oneByOne' | 'draftTogether'>
>

const QuestionsHarness = ({ questionCount, startPaused = false, ...over }: HarnessProps) => {
  const methods = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      startPaused,
      ...over,
      questions: Array.from({ length: questionCount }, () => ({ ...defaultQuestion })),
    },
  })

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
    const label = /Open the questions yourself/
    const oneByOneLabel = /Question by question/
    const showAllLabel = /Show every question/
    // The question cards have checkboxes of their own: the card's switches are the named ones.
    const switches = () => screen.queryAllByRole('checkbox').filter((checkbox) => checkbox.hasAttribute('name'))
    const names = () => switches().map((checkbox) => checkbox.getAttribute('name'))

    it('offers question by question and starting paused on every vote when the flag is on, both off', () => {
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })

      expect(screen.getByRole('heading', { name: 'How voters answer' })).toBeInTheDocument()
      expect(names()).toEqual(['oneByOne', 'startPaused'])
      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toBeEnabled()
      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toHaveAccessibleDescription(
        /one question per screen/
      )
      expect(screen.getByRole('checkbox', { name: label })).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(/start paused/)
      expect(screen.queryByRole('checkbox', { name: showAllLabel })).not.toBeInTheDocument()
    })

    it('toggles question by question on a vote that does not start paused', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })

      await user.click(screen.getByRole('checkbox', { name: oneByOneLabel }))

      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toBeChecked()
    })

    it('shows the show every question switch, off, only once the questions start paused', async () => {
      const user = userEvent.setup()
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })

      await user.click(screen.getByRole('checkbox', { name: label }))

      expect(names()).toEqual(['oneByOne', 'startPaused', 'showAllQuestions'])
      expect(screen.getByRole('checkbox', { name: showAllLabel })).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: showAllLabel })).toHaveAccessibleDescription(/voting page/)

      await user.click(screen.getByRole('checkbox', { name: showAllLabel }))
      expect(screen.getByRole('checkbox', { name: showAllLabel })).toBeChecked()

      await user.click(screen.getByRole('checkbox', { name: label }))
      expect(screen.queryByRole('checkbox', { name: showAllLabel })).not.toBeInTheDocument()
    })

    it('hides the card when the flag is off', () => {
      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(switches()).toEqual([])
    })

    it('keeps a draft that started paused on, read-only, when the flag is off', () => {
      render(<QuestionsHarness questionCount={1} startPaused />, {
        appEnv: { QUESTION_BY_QUESTION: false },
      })

      expect(screen.getByRole('checkbox', { name: label })).toBeChecked()
      for (const checkbox of switches()) expect(checkbox).toBeDisabled()
      expect(names()).toEqual(['oneByOne', 'startPaused', 'showAllQuestions'])
      expect(screen.getByText(/can't change them here/)).toBeInTheDocument()
    })

    it('keeps a draft stored together read-only when the flag is off', () => {
      render(<QuestionsHarness questionCount={1} draftTogether />, { appEnv: { QUESTION_BY_QUESTION: false } })

      expect(names()).toEqual(['oneByOne', 'startPaused'])
      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).not.toBeChecked()
      for (const checkbox of switches()) expect(checkbox).toBeDisabled()
    })
  })
})
