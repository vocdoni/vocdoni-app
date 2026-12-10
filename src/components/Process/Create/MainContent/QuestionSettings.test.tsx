import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm, UseFormReturn } from 'react-hook-form'
import { render, screen } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process, SelectorTypes } from '../common'
import { QuestionSettings } from './QuestionSettings'

const mockToast = vi.fn()

// The test render wraps the app's ToastProvider, so keep the rest of the module real.
vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mockToast,
}))

// Exposes the form the question settings write to, so the tests can set values the way a draft load does.
let form: UseFormReturn<Process>

const QuestionSettingsHarness = ({
  questions = defaultProcessValues.questions,
  resultVisibility = defaultProcessValues.resultVisibility,
}: {
  questions?: Process['questions']
  resultVisibility?: Process['resultVisibility']
}) => {
  const methods = useForm<Process>({ defaultValues: { ...defaultProcessValues, questions, resultVisibility } })
  form = methods

  return (
    <FormProvider {...methods}>
      {questions.map((_, index) => (
        <QuestionSettings key={index} index={index} control={methods.control} setValue={methods.setValue} />
      ))}
    </FormProvider>
  )
}

describe('QuestionSettings', () => {
  beforeEach(() => {
    mockToast.mockClear()
  })

  it('shows each question its own type', () => {
    render(
      <QuestionSettingsHarness
        questions={[{ ...defaultQuestion }, { ...defaultQuestion, type: SelectorTypes.Multiple }]}
      />
    )

    expect(screen.getByText('Single choice')).toBeInTheDocument()
    expect(screen.getByText('Multiple choice')).toBeInTheDocument()
  })

  it('toggles extended info for a single question', async () => {
    render(<QuestionSettingsHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion }]} />)
    const [first, second] = screen.getAllByRole('checkbox', { name: 'Extended info' })

    // The switch is an Ark UI machine feeding a react-hook-form `Controller`: the
    // resulting form update lands a tick after the click, so it needs awaiting.
    await userEvent.click(first)

    expect(first).toBeChecked()
    expect(second).not.toBeChecked()
  })

  describe('blank vote notice', () => {
    const blankChoice = { ...defaultQuestion, blankChoice: true, blankChoiceTitle: 'Blank vote' }

    const pickQuestionType = async (option: string, index = 0) => {
      const user = userEvent.setup()
      await user.click(screen.getAllByRole('combobox', { name: 'Question type' })[index])
      await user.click(await screen.findByText(option))
    }

    it('tells the organizer when making a question multiple choice turns its blank option off', async () => {
      render(<QuestionSettingsHarness resultVisibility='hidden' questions={[blankChoice]} />)

      await pickQuestionType('Multiple choice')

      expect(mockToast).toHaveBeenCalledTimes(1)
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Blank votes were turned off on 1 multiple choice question because results are hidden.',
          type: 'info',
        })
      )
      expect(form.getValues('questions.0.blankChoice')).toBe(false)
      expect(form.getValues('questions.0.blankChoiceTitle')).toBeUndefined()
    })

    it('leaves the blank option of the other questions on', async () => {
      render(<QuestionSettingsHarness resultVisibility='hidden' questions={[blankChoice, blankChoice]} />)

      await pickQuestionType('Multiple choice', 1)

      expect(form.getValues('questions.0.blankChoice')).toBe(true)
      expect(form.getValues('questions.1.blankChoice')).toBe(false)
      expect(form.getValues('questions.1.blankChoiceTitle')).toBeUndefined()
    })

    it('says nothing with live results', async () => {
      render(<QuestionSettingsHarness resultVisibility='live' questions={[blankChoice]} />)

      await pickQuestionType('Multiple choice')

      expect(mockToast).not.toHaveBeenCalled()
    })

    it('says nothing when the question has no blank option', async () => {
      render(<QuestionSettingsHarness resultVisibility='hidden' questions={[defaultQuestion]} />)

      await pickQuestionType('Multiple choice')

      expect(mockToast).not.toHaveBeenCalled()
    })

    it('says nothing when a draft loads with the blank option already locked', () => {
      render(
        <QuestionSettingsHarness
          resultVisibility='hidden'
          questions={[{ ...blankChoice, type: SelectorTypes.Multiple }]}
        />
      )

      expect(mockToast).not.toHaveBeenCalled()
    })

    it('says nothing on a programmatic change', () => {
      render(<QuestionSettingsHarness resultVisibility='hidden' questions={[blankChoice]} />)

      act(() => form.setValue('questions.0.type', SelectorTypes.Multiple))

      expect(mockToast).not.toHaveBeenCalled()
    })
  })
})
