import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps, ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { AllProviders } from '~src/test-utils'
import { VoterFlowContext } from './flow-context'
import { testFlow } from './test-flow'
import { initialVoterState } from './voter-flow'
import { voterComponents } from './voter-components'

const slot = <K extends keyof typeof voterComponents>(key: K) => voterComponents[key] as ComponentType<any>
const flow = testFlow()
const tree = (ui: React.ReactElement) => (
  <AllProviders>
    <VoterFlowContext.Provider value={flow}>{ui}</VoterFlowContext.Provider>
  </AllProviders>
)
const renderSlot = (ui: React.ReactElement) => render(tree(ui))

describe('voter confirmation slots (audit F3)', () => {
  it('the shell renders the prompt bare, only while open', () => {
    const Shell = slot('ConfirmShell')
    const { rerender } = renderSlot(<Shell isOpen={false} onClose={() => {}} content={<p>prompt</p>} />)
    expect(screen.queryByText('prompt')).toBeNull()
    rerender(tree(<Shell isOpen onClose={() => {}} content={<p>prompt</p>} />))
    expect(screen.getByText('prompt')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the confirmation confirms once on mount and draws nothing', () => {
    const Confirmation = slot('QuestionsConfirmation')
    const onConfirm = vi.fn()
    const { rerender } = renderSlot(
      <Confirmation election={{}} answers={{}} answersView={[]} onConfirm={onConfirm} onCancel={() => {}} />
    )
    rerender(
      tree(<Confirmation election={{}} answers={{}} answersView={[]} onConfirm={onConfirm} onCancel={() => {}} />)
    )
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('tap to rank (board V4VoterWide 6)', () => {
  const Rank = slot('QuestionRankChoice')
  const props = (position: number | null, taken: boolean[]): ComponentProps<typeof Rank> => ({
    choice: { title: { default: 'Teulada' }, value: 0 },
    value: '0',
    label: 'Teulada',
    compact: true,
    hasImage: false,
    canOpenImageModal: false,
    presentation: 'basic',
    position,
    options: taken.map((isTaken, i) => ({ position: i + 1, label: `#${i + 1}`, taken: isTaken })),
    onRank: vi.fn(),
  })

  it('an unranked option shows and takes the next free place', () => {
    const p = props(null, [true, false, false])
    renderSlot(<Rank {...p} />)
    const button = screen.getByRole('button', { pressed: false })
    expect(button).toHaveTextContent('2')
    fireEvent.click(button)
    expect(p.onRank).toHaveBeenCalledWith(2)
  })

  it('a ranked option gives its place back on a second tap', () => {
    const p = props(1, [false, false, false])
    renderSlot(<Rank {...p} />)
    fireEvent.click(screen.getByRole('button', { pressed: true }))
    expect(p.onRank).toHaveBeenCalledWith(null)
  })

  // axe label-content-name-mismatch: the name must contain what the button shows, starting with its label.
  it('is named by its visible label, the badge hidden, with the place it holds or would take as its description', () => {
    renderSlot(<Rank {...props(null, [true, false, false])} />)
    const unranked = screen.getByRole('button', { pressed: false })
    expect(unranked).toHaveAccessibleName(/^Teulada/)
    expect(unranked).toHaveAccessibleName('Teulada')
    expect(unranked).not.toHaveAttribute('aria-label')
    expect(unranked).toHaveAccessibleDescription('voter.question.rank_unranked')
    expect(unranked.querySelector('[aria-hidden="true"]')).toHaveTextContent('2')
  })

  it('a ranked option describes its place out of the total', () => {
    renderSlot(<Rank {...props(2, [true, false, false])} />)
    const ranked = screen.getByRole('button', { pressed: true })
    expect(ranked).toHaveAccessibleName('Teulada')
    expect(ranked).toHaveAccessibleDescription('voter.question.rank_position')
  })
})

describe('the voter question slot', () => {
  const Question = slot('ElectionQuestion')
  // Two of four people, with room for a blank vote (a pick-slot protocol that reserves abstain values).
  const question = {
    id: 'q2',
    title: { default: 'Qui vols a les dues vocalies?' },
    choices: [0, 1, 2, 3].map((value) => ({ title: { default: `P${value}` }, value })),
    type: 'multichoice',
    typeSetup: { maxChoices: 2, minChoices: 0, uniqueChoices: false },
    ballotProtocol: {
      maxCount: 2,
      maxValue: 5,
      maxVoteOverwrites: 0,
      costExponent: 1,
      uniqueValues: true,
      maxTotalCost: 0,
      costFromWeight: false,
    },
  }
  const renderQuestion = (answer: unknown, shown: typeof question = question, selectionMode = 'multiple') => {
    const flow = testFlow({
      state: { ...initialVoterState, answers: answer === undefined ? {} : { '1': answer as string[] } },
    })
    return render(
      <AllProviders>
        <VoterFlowContext.Provider value={flow}>
          <Question
            question={shown}
            index='1'
            layout='list'
            invalid={false}
            hasExtendedChoices={false}
            selectionMode={selectionMode}
            title='Qui vols a les dues vocalies?'
            fields={<div>fields</div>}
          />
        </VoterFlowContext.Provider>
      </AllProviders>
    )
  }

  it('labels the options by the screen heading, and draws no blank row where the question has no blank choice', () => {
    renderQuestion(undefined)
    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'voter-question-1-title')
    expect(screen.queryByText('voter.question.blank')).toBeNull()
  })

  // A ranked option's card draws no image, so its question keeps the column. jsdom does not read the recipe's CSS
  // layer, so the look is told by its class: the same styles give the same one.
  it('lays options with an image out as a grid, unless they are ranked', () => {
    const image = { default: 'https://example.com/p.jpg' }
    const withImages = { ...question, choices: question.choices.map((choice) => ({ ...choice, meta: { image } })) }
    const look = (shown: typeof question, selectionMode: string) => {
      const { unmount } = renderQuestion(undefined, shown, selectionMode)
      const { className } = screen.getByRole('group')
      unmount()
      return className
    }
    const column = look(question, 'multiple')
    expect(look(withImages, 'multiple')).not.toBe(column)
    expect(look(withImages, 'ranked')).toBe(column)
  })

  it('keeps the live hint in the page while it has nothing to say, so its first message is announced', () => {
    renderQuestion(undefined)
    expect(document.querySelector('[aria-live="polite"]')).toBeEmptyDOMElement()
  })

  it('counts the choices against the limit and says when it can be left as it is', () => {
    renderQuestion(['0'])
    expect(screen.getByText('voter.question.chosen voter.question.can_leave')).toBeInTheDocument()
  })

  describe('with a blank choice and a range of two to three', () => {
    const withBlank = {
      ...question,
      choices: [
        ...[0, 1, 2].map((value) => ({ title: { default: `P${value}` }, value })),
        { title: { default: 'Blank' }, value: 3, blank: true },
      ],
      typeSetup: { maxChoices: 3, minChoices: 2, uniqueChoices: false },
      ballotProtocol: { ...question.ballotProtocol, maxCount: 3 },
    }

    it('shows no count for a blank vote alone, which is a complete answer', () => {
      renderQuestion(['3'], withBlank)
      expect(document.querySelector('[aria-live="polite"]')).toBeEmptyDOMElement()
    })

    it('counts two ordinary choices against the range', () => {
      renderQuestion(['0', '1'], withBlank)
      expect(screen.getByText('voter.question.chosen voter.question.can_leave')).toBeInTheDocument()
    })
  })

  it('says how many a capped approval takes, and asks for the extra ones to go past the cap', () => {
    const approval = {
      id: 'q3',
      title: { default: 'Qui aproves?' },
      choices: [0, 1, 2, 3].map((value) => ({ title: { default: `P${value}` }, value })),
      metadata: { type: { name: 'approval' } },
      typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: false },
    }
    const renderApproval = (answer: string[]) =>
      render(
        <AllProviders>
          <VoterFlowContext.Provider value={testFlow({ state: { ...initialVoterState, answers: { '1': answer } } })}>
            <Question
              question={approval}
              index='1'
              layout='list'
              invalid={false}
              hasExtendedChoices={false}
              selectionMode='multiple'
              title='Qui aproves?'
              fields={<div>fields</div>}
            />
          </VoterFlowContext.Provider>
        </AllProviders>
      )
    const { unmount } = renderApproval(['0'])
    expect(screen.getByText('voter.question.chosen')).toBeInTheDocument()
    unmount()
    renderApproval(['0', '1', '2'])
    expect(screen.getByText('voter.question.approval_over')).toBeInTheDocument()
  })
})

describe('the voter question error slot', () => {
  const Error = slot('QuestionsError')

  it("says nothing for a question's field validation: the hint and the off button already do", () => {
    renderSlot(<Error error='Ordena les 3 opcions' variant='field' />)
    expect(screen.queryByText('Ordena les 3 opcions')).not.toBeInTheDocument()
  })

  it('still shows the form-level cast error', () => {
    renderSlot(<Error error='El vot no ha arribat' variant='form' />)
    expect(screen.getByRole('alert')).toHaveTextContent('El vot no ha arribat')
  })

  it('still shows a locked question notice, which carries the question id', () => {
    renderSlot(<Error error='Pendent de reenviar' variant='field' data-question-id='q1' />)
    expect(screen.getByRole('alert')).toHaveTextContent('Pendent de reenviar')
  })
})

describe("the voter's option with an image", () => {
  const Choice = slot('QuestionChoice')
  const image = { default: 'https://example.com/pool.jpg', thumbnail: 'https://example.com/pool-thumb.jpg' }
  const choiceProps = (over: Record<string, unknown> = {}) => ({
    choice: { title: { default: 'Piscina' }, value: 0 },
    value: '0',
    label: 'Piscina',
    image,
    compact: false,
    hasImage: true,
    canOpenImageModal: true,
    presentation: 'extended',
    selectionMode: 'single',
    selected: false,
    disabled: false,
    controlType: 'radio',
    dataAttrs: { 'data-layout': 'grid', 'data-choice-media': '' },
    onSelect: vi.fn(),
    ...over,
  })
  const opener = () => screen.getByRole('button', { name: 'Show the whole image of Piscina' })
  const wholeImage = () => screen.getByRole('dialog').querySelector('img')

  it.each([
    ['radio', 'single'],
    ['checkbox', 'multiple'],
  ])('is chosen by tapping its image (%s)', async (controlType, selectionMode) => {
    const props = choiceProps({ controlType, selectionMode })
    renderSlot(<Choice {...props} />)
    await userEvent.click(screen.getByAltText('Piscina'))
    expect(props.onSelect).toHaveBeenCalledTimes(1)
    expect(props.onSelect).toHaveBeenCalledWith(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['radio', 'single', false],
    ['radio', 'single', true],
    ['checkbox', 'multiple', false],
    ['checkbox', 'multiple', true],
  ])('opens the whole image and chooses nothing (%s, %s choice, disabled: %s)', async (controlType, mode, disabled) => {
    const props = choiceProps({ controlType, selectionMode: mode, disabled })
    renderSlot(<Choice {...props} />)
    expect(opener()).toBeEnabled()
    expect(opener()).toHaveAttribute('aria-haspopup', 'dialog')

    // Without the focus, which Safari does not give to a pressed button
    fireEvent.click(opener())
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Piscina')
    expect(wholeImage()).toHaveAttribute('src', image.default)
    expect(props.onSelect).not.toHaveBeenCalled()

    await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener()).toHaveFocus())
    expect(props.onSelect).not.toHaveBeenCalled()
  })

  it.each(['radio', 'checkbox'])('keeps the button out of the name of the option (%s)', (controlType) => {
    // The image's alternative text and the label
    renderSlot(<Choice {...choiceProps({ controlType, description: 'Obres' })} />)
    const option = screen.getByRole(controlType)
    expect(option).toHaveAccessibleName(controlType === 'radio' ? 'Piscina Piscina Obres' : 'Piscina Obres')
    expect(opener().closest('label')).toBeNull()
  })

  it('shows the cut when it is all there is', async () => {
    renderSlot(<Choice {...choiceProps({ image: { thumbnail: image.thumbnail } })} />)
    await userEvent.click(opener())
    expect(wholeImage()).toHaveAttribute('src', image.thumbnail)
  })

  it('has no button when it has no image', () => {
    renderSlot(<Choice {...choiceProps({ image: undefined, hasImage: false })} />)
    expect(screen.getByRole('radio')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('takes its dialog with it when it goes away', async () => {
    const { rerender } = renderSlot(<Choice {...choiceProps()} />)
    await userEvent.click(opener())
    rerender(tree(<p>Votació tancada</p>))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sends the button from the server, and not the whole image', () => {
    const html = renderToString(tree(<Choice {...choiceProps()} />))
    expect(html).toContain('Show the whole image of Piscina')
    expect(html).not.toContain(image.default)
  })
})
