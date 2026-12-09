import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { render, screen } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process } from '../common'
import { BlankChoiceSwitch } from './BlankChoiceSwitch'

const BlankChoiceSwitchHarness = ({
  questions = defaultProcessValues.questions,
}: {
  questions?: Process['questions']
}) => {
  const methods = useForm<Process>({ defaultValues: { ...defaultProcessValues, questions } })

  return (
    <FormProvider {...methods}>
      {questions.map((_, index) => (
        <BlankChoiceSwitch key={index} index={index} control={methods.control} />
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
})
