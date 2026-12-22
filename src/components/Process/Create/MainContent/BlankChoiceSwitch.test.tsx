import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm, UseFormReturn } from 'react-hook-form'
import { render, screen } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process, SelectorTypes } from '../common'
import { BlankChoiceSwitch } from './BlankChoiceSwitch'

// Exposes the form the switches write to, so the tests can read the stored values.
let form: UseFormReturn<Process>

const BlankChoiceSwitchHarness = ({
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
        <BlankChoiceSwitch key={index} index={index} control={methods.control} setValue={methods.setValue} />
      ))}
    </FormProvider>
  )
}

describe('BlankChoiceSwitch', () => {
  it('toggles the blank choice for a single question only', async () => {
    render(<BlankChoiceSwitchHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion }]} />)
    const [first, second] = screen.getAllByRole('checkbox', { name: 'Add a blank vote option' })

    // The switch is an Ark UI machine feeding a react-hook-form `Controller`: the
    // resulting form update lands a tick after the click, so it needs awaiting.
    await userEvent.click(first)

    expect(first).toBeChecked()
    expect(second).not.toBeChecked()
  })

  it('pins the blank title on the question it is turned on for', async () => {
    render(<BlankChoiceSwitchHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion }]} />)
    const [first] = screen.getAllByRole('checkbox', { name: 'Add a blank vote option' })

    await userEvent.click(first)

    expect(form.getValues('questions.0.blankChoiceTitle')).toBe('Blank vote')
    expect(form.getValues('questions.1.blankChoice')).toBeFalsy()
    expect(form.getValues('questions.1.blankChoiceTitle')).toBeUndefined()
  })

  it('clears the blank title when the switch is turned off', async () => {
    render(<BlankChoiceSwitchHarness questions={[{ ...defaultQuestion, blankChoiceTitle: 'Vot en blanc' }]} />)
    const [first] = screen.getAllByRole('checkbox', { name: 'Add a blank vote option' })

    await userEvent.click(first)
    expect(form.getValues('questions.0.blankChoiceTitle')).toBe('Blank vote')

    await userEvent.click(first)

    expect(first).not.toBeChecked()
    expect(form.getValues('questions.0.blankChoiceTitle')).toBeUndefined()
  })

  it('keeps the switch available on a multiple choice question while results are hidden', () => {
    render(
      <BlankChoiceSwitchHarness
        questions={[{ ...defaultQuestion, type: SelectorTypes.Multiple, blankChoice: true }]}
        resultVisibility='hidden'
      />
    )
    const switchInput = screen.getByRole('checkbox', { name: 'Add a blank vote option' })

    expect(switchInput).toBeEnabled()
    expect(switchInput).toBeChecked()
  })
})
