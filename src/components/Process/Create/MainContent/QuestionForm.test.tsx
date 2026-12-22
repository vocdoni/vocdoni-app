import { FormProvider, useForm } from 'react-hook-form'
import { render, screen } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process, SelectorTypes } from '../common'
import { OptionImagesProvider, useOptionImages } from '../OptionImages/useOptionImages'
import { QuestionForm } from './QuestionForm'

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

vi.mock('~queries/storage', () => ({ useStoreImages: () => vi.fn() }))

const QuestionFormHarness = ({ questions }: { questions: Process['questions'] }) => {
  const methods = useForm<Process>({ defaultValues: { ...defaultProcessValues, questions } })
  const { images } = useOptionImages(methods)

  return (
    <FormProvider {...methods}>
      <OptionImagesProvider value={images}>
        {questions.map((_, index) => (
          <QuestionForm
            key={index}
            index={index}
            total={questions.length}
            questionId={`question-${index}`}
            onRemove={vi.fn()}
            control={methods.control}
            setValue={methods.setValue}
          />
        ))}
      </OptionImagesProvider>
    </FormProvider>
  )
}

describe('QuestionForm', () => {
  it('gives every question its own settings', () => {
    render(<QuestionFormHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion }]} />)

    expect(screen.getAllByRole('checkbox', { name: 'Extended info' })).toHaveLength(2)
    expect(screen.getAllByText('Single choice')).toHaveLength(2)
  })

  it('renders extended choice cards only for the questions that asked for them', () => {
    render(<QuestionFormHarness questions={[{ ...defaultQuestion, extendedInfo: true }, { ...defaultQuestion }]} />)

    // Only the extended editor has images, one per choice: the two of the first question, none of the second.
    expect(screen.getAllByRole('group', { name: /^Image for option/ })).toHaveLength(2)
  })

  it('renders plain choices when no question asked for extended info', () => {
    render(<QuestionFormHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion }]} />)

    expect(screen.queryByRole('group', { name: /^Image for option/ })).not.toBeInTheDocument()
  })

  it('offers the blank vote switch for single and multiple choice questions', () => {
    render(
      <QuestionFormHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion, type: SelectorTypes.Multiple }]} />
    )

    expect(screen.getAllByRole('checkbox', { name: 'Add a blank vote option' })).toHaveLength(2)
  })

  it('shows the selection limits only for multiple-choice questions', () => {
    render(
      <QuestionFormHarness questions={[{ ...defaultQuestion }, { ...defaultQuestion, type: SelectorTypes.Multiple }]} />
    )

    expect(screen.getAllByText('Selection limits:')).toHaveLength(1)
  })
})
