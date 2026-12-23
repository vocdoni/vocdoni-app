import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { render, screen, waitFor, within } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, Process } from '../common'
import { OptionImagesProvider, useOptionImages } from '../OptionImages/useOptionImages'
import ExtendedQuestionEditor from './ExtendedQuestionEditor'

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: { role: 'button' },
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: undefined,
    isDragging: false,
  }),
}))

vi.mock('~components/Editor', () => ({
  default: ({ defaultValue }: { defaultValue: string }) => <div data-testid='editor'>{defaultValue}</div>,
}))

vi.mock('~queries/storage', () => ({ useStoreImages: () => vi.fn() }))

const Harness = ({
  options,
  append = vi.fn(),
  remove = vi.fn(),
}: {
  options: string[]
  append?: (value: { option: string; description: string }) => void
  remove?: (index: number) => void
}) => {
  const form = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      questions: [
        {
          ...defaultQuestion,
          options: options.map((option) => ({ option, description: `About ${option}` })),
        },
      ],
    },
  })
  const { images } = useOptionImages(form)
  return (
    <FormProvider {...form}>
      <OptionImagesProvider value={images}>
        <ExtendedQuestionEditor
          index={0}
          control={form.control}
          questionOptions={options.map((id) => ({ id }))}
          append={append}
          remove={remove}
        />
      </OptionImagesProvider>
    </FormProvider>
  )
}

const cards = () => [...document.querySelectorAll<HTMLElement>('[data-choice-card]')]

describe('ExtendedQuestionEditor', () => {
  it('gives each option a card with its own image, title and description', () => {
    render(<Harness options={['A', 'B']} />)

    expect(cards()).toHaveLength(2)
    const second = within(cards()[1])
    expect(second.getByRole('group', { name: 'Image for option 2' })).toBeInTheDocument()
    expect(second.getByRole('textbox')).toHaveValue('B')
    expect(second.getByTestId('editor')).toHaveTextContent('About B')
    expect(second.getByRole('button', { name: 'Drag to reorder' })).toBeInTheDocument()
  })

  it('removes an option from the button of its card, named by a tooltip as it is only an icon', async () => {
    const user = userEvent.setup()
    const remove = vi.fn()
    render(<Harness options={['A', 'B', 'C']} remove={remove} />)
    const removeSecond = within(cards()[1]).getByRole('button', { name: 'Remove option' })

    await user.hover(removeSecond)
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Remove option'))
    await user.click(removeSecond)

    expect(remove).toHaveBeenCalledWith(1)
  })

  it('keeps the two options that a question needs', () => {
    render(<Harness options={['A', 'B']} />)

    expect(screen.queryByRole('button', { name: 'Remove option' })).not.toBeInTheDocument()
  })

  it('adds an option from a keyboard-reachable button', async () => {
    const user = userEvent.setup()
    const append = vi.fn()

    render(<Harness options={['A']} append={append} />)

    const add = screen.getByRole('button', { name: 'Add option' })
    add.focus()
    await user.keyboard('{Enter}')

    expect(append).toHaveBeenCalledWith({ option: '', description: '' })
  })
})
