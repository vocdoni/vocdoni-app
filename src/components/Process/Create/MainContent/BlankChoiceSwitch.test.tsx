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

  describe('with hidden results', () => {
    const multiple = { ...defaultQuestion, type: SelectorTypes.Multiple }
    const hint = 'Blank votes are not available on multiple choice questions while results are hidden.'

    it('locks the switch on a multiple choice question while results are hidden', () => {
      render(<BlankChoiceSwitchHarness questions={[multiple]} />)
      const switchInput = screen.getByRole('checkbox', { name: 'Add a blank vote option' })

      expect(switchInput).toBeDisabled()
      expect(switchInput).not.toBeChecked()
      expect(switchInput).toHaveAccessibleDescription(hint)
    })

    it('keeps the switch available on a single choice question while results are hidden', () => {
      render(<BlankChoiceSwitchHarness questions={[{ ...defaultQuestion }, multiple]} />)
      const [single, multipleSwitch] = screen.getAllByRole('checkbox', { name: 'Add a blank vote option' })

      expect(single).toBeEnabled()
      expect(multipleSwitch).toBeDisabled()
      expect(screen.getAllByText(hint)).toHaveLength(1)
    })

    it('keeps the switch available on a multiple choice question with live results', () => {
      render(<BlankChoiceSwitchHarness questions={[multiple]} resultVisibility='live' />)

      expect(screen.getByRole('checkbox', { name: 'Add a blank vote option' })).toBeEnabled()
      expect(screen.queryByText(hint)).not.toBeInTheDocument()
    })

    it('shows a stored blank choice as off once the question is locked', () => {
      render(
        <BlankChoiceSwitchHarness
          questions={[{ ...defaultQuestion, blankChoice: true, blankChoiceTitle: 'Vot en blanc' }]}
        />
      )
      const switchInput = screen.getByRole('checkbox', { name: 'Add a blank vote option' })
      expect(switchInput).toBeChecked()

      act(() => form.setValue('questions.0.type', SelectorTypes.Multiple))

      expect(switchInput).toBeDisabled()
      expect(switchInput).not.toBeChecked()
    })

    it('unlocks when the results become live', () => {
      render(<BlankChoiceSwitchHarness questions={[{ ...multiple, blankChoice: true }]} />)
      const switchInput = screen.getByRole('checkbox', { name: 'Add a blank vote option' })
      expect(switchInput).toBeDisabled()
      expect(switchInput).not.toBeChecked()

      act(() => form.setValue('resultVisibility', 'live'))

      expect(switchInput).toBeEnabled()
      expect(switchInput).toBeChecked()
      expect(screen.queryByText(hint)).not.toBeInTheDocument()
    })
  })
})
