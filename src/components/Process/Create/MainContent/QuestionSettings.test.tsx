import userEvent from '@testing-library/user-event'
import { FormProvider, useForm, UseFormReturn } from 'react-hook-form'
import { render, screen } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process, SelectorTypes } from '../common'
import { QuestionSettings } from './QuestionSettings'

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

  it('keeps the blank option on when a question becomes multiple choice with hidden results', async () => {
    const blankChoice = { ...defaultQuestion, blankChoice: true, blankChoiceTitle: 'Blank vote' }
    render(<QuestionSettingsHarness resultVisibility='hidden' questions={[blankChoice]} />)

    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: 'Question type' }))
    await user.click(await screen.findByText('Multiple choice'))

    expect(form.getValues('questions.0.type')).toBe(SelectorTypes.Multiple)
    expect(form.getValues('questions.0.blankChoice')).toBe(true)
    expect(form.getValues('questions.0.blankChoiceTitle')).toBe('Blank vote')
  })
})
