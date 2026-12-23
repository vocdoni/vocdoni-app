import userEvent, { type UserEvent } from '@testing-library/user-event'
import { act } from 'react'
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'
import type { MockInstance } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '~src/test-utils'
import { DamagedImageError, type PreparedOptionImage } from '~utils/images/prepare'
import { defaultProcessValues, defaultQuestion, type Option, type Process } from '../common'
import { OptionImageField } from './OptionImageField'
import { OptionImagesProvider, useOptionImages } from './useOptionImages'

const storage = vi.hoisted(() => ({ store: vi.fn(), read: vi.fn() }))
vi.mock('~queries/storage', () => ({ useStoreImages: () => storage.store, useStoredImage: storage.read }))

// jsdom has no canvas
const prepare = vi.hoisted(() => vi.fn())
const prepareCut = vi.hoisted(() => vi.fn())
vi.mock('~utils/images/prepare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/images/prepare')>()),
  prepareOptionImage: prepare,
  prepareCut,
}))

const stored = { default: 'https://img.example/whole.jpg', thumbnail: 'https://img.example/cut.jpg' }
const older = { default: 'https://img.example/older-whole.jpg', thumbnail: 'https://img.example/older-cut.jpg' }

const photo = () => new File(['x'], 'photo.png', { type: 'image/png' })
const pdf = () => new File(['x'], 'notes.pdf', { type: 'application/pdf' })
const heavyPhoto = () => Object.defineProperty(photo(), 'size', { value: 25_000_001 })

let user: UserEvent
let form: UseFormReturn<Process>
/** What ends each file's preparation, and each request, in the order they began. */
let preparations: PromiseWithResolvers<PreparedOptionImage>[]
let requests: PromiseWithResolvers<string[]>[]

const Wizard = ({ options }: { options: Option[] }) => {
  form = useForm<Process>({
    defaultValues: { ...defaultProcessValues, questions: [{ ...defaultQuestion, extendedInfo: true, options }] },
  })
  const { images } = useOptionImages(form)
  return (
    <FormProvider {...form}>
      <OptionImagesProvider value={images}>
        {options.map((option, index) => (
          <section key={option.option} data-testid={option.option}>
            <OptionImageField questionIndex={0} optionIndex={index}>
              <input aria-label={`Title of ${option.option}`} />
            </OptionImageField>
          </section>
        ))}
      </OptionImagesProvider>
    </FormProvider>
  )
}

/** The cards of two options, B being the one under test. */
const renderCards = (image?: Option['image']) => render(<Wizard options={[{ option: 'A' }, { option: 'B', image }]} />)

const card = () => screen.getByTestId('B')
const group = () => screen.getByRole('group', { name: 'Image for option 2' })
const fileInput = () => group().querySelector<HTMLInputElement>('input[type=file]')
const button = (name: string | RegExp) => within(card()).getByRole('button', { name })
const buttons = () =>
  within(card())
    .queryAllByRole('button')
    .map((element) => element.getAttribute('aria-label') ?? element.textContent)
const tile = () => button(/^Upload an image/)
const picture = () => card().querySelector('img')
const loader = () => card().querySelector('.chakra-spinner')
const message = () => within(card()).queryByRole('alert')
const status = () => within(card()).getByRole('status')
const smallNote = () => within(card()).queryByText('Small image. It may look blurred.')

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

/** The browser gives the files to the input once the system's dialog closes. The focus stays where it was. */
const pick = async (...files: File[]) => {
  await act(async () => fireEvent.change(fileInput(), { target: { files } }))
  await tick()
}
const dataTransfer = (files: File[]) => ({ files, types: ['Files'] })
const drag = async (files = [photo()]) => {
  await act(async () => fireEvent.dragEnter(group(), { dataTransfer: dataTransfer(files) }))
  await tick()
}
const drop = async (...files: File[]) => {
  await act(async () => fireEvent.drop(group(), { dataTransfer: dataTransfer(files) }))
  await tick()
}

const prepared = () =>
  act(async () => preparations.at(-1).resolve({ whole: new File([], 'whole'), cut: new File([], 'cut') }))
const damaged = () => act(async () => preparations.at(-1).reject(new DamagedImageError()))
const store = () => act(async () => requests.at(-1).resolve([stored.default, stored.thumbnail]))
const fail = () => act(async () => requests.at(-1).reject(new Error('Failed to fetch')))

const upload = async () => {
  await pick(photo())
  await prepared()
}
const failFirst = async () => {
  renderCards()
  await upload()
  await fail()
}
const failReplacement = async () => {
  renderCards(older)
  await upload()
  await fail()
}

/** Loads the picture with a size: jsdom loads none. */
const load = (naturalWidth: number, naturalHeight: number) => {
  Object.defineProperties(picture(), {
    naturalWidth: { value: naturalWidth, configurable: true },
    naturalHeight: { value: naturalHeight, configurable: true },
  })
  fireEvent.load(picture())
}

beforeEach(() => {
  user = userEvent.setup()
  preparations = []
  requests = []
  prepare.mockReset().mockImplementation(() => {
    const preparation = Promise.withResolvers<PreparedOptionImage>()
    preparations.push(preparation)
    return preparation.promise
  })
  storage.store.mockReset().mockImplementation(() => {
    const request = Promise.withResolvers<string[]>()
    requests.push(request)
    return request.promise
  })
  URL.createObjectURL = () => `blob:cut-${requests.length + 1}`
  URL.revokeObjectURL = () => {}
  // A failed upload is logged on purpose; any other error still reaches the console
  const log = vi.mocked(console.error).getMockImplementation()
  vi.mocked(console.error).mockImplementation((...args: unknown[]) => {
    if (args[0] !== 'Error uploading image:') log(...args)
  })
})

describe('what the card shows', () => {
  it('without an image, a button to upload one', async () => {
    renderCards()

    expect(tile()).toHaveTextContent('JPG or PNG')
    expect(buttons()).toHaveLength(1)
    expect(picture()).toBeNull()
    expect(message()).toBeNull()

    const open = vi.spyOn(fileInput(), 'click')
    await user.click(tile())
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('with a file over it, where to drop it, whatever the file is', async () => {
    renderCards()

    // Some browsers do not tell the type until it is dropped
    await drag([pdf()])
    expect(button('Drop it here')).toHaveTextContent(/^Drop it here$/)

    await act(async () => fireEvent.dragLeave(group(), { dataTransfer: dataTransfer([photo()]) }))
    expect(tile()).toBeInTheDocument()
  })

  it('while the first image is prepared, a loader and nothing to press', async () => {
    renderCards()
    await pick(photo())

    expect(loader()).toBeInTheDocument()
    expect(buttons()).toEqual([])
    expect(picture()).toBeNull()

    await prepared()
    expect(picture()).toHaveAttribute('src', 'blob:cut-1')
    expect(loader()).toBeInTheDocument()
    expect(buttons()).toEqual([])
  })

  it('with an image, its cut, "Adjust", "Change" and "Remove image"', async () => {
    renderCards(older)

    expect(picture()).toHaveAttribute('src', older.thumbnail)
    expect(buttons()).toEqual(['Adjust', 'Change', 'Remove image'])

    const open = vi.spyOn(fileInput(), 'click')
    await user.click(button('Change'))
    expect(open).toHaveBeenCalledTimes(1)

    await user.click(button('Remove image'))
    expect(tile()).toBeInTheDocument()
    expect(form.getValues('questions.0.options.1.image')).toBeUndefined()
  })

  it('with an image saved before there were cuts, the image itself', () => {
    renderCards({ default: older.default })
    expect(picture()).toHaveAttribute('src', older.default)
  })

  it('with a file over an image, that it would be replaced, and its buttons stay', async () => {
    renderCards(older)
    await drag()

    expect(within(card()).getByText('Drop it here to replace it')).toBeInTheDocument()
    expect(buttons()).toEqual(['Adjust', 'Change', 'Remove image'])
  })

  it('while an image is replaced, the current one until the new one is ready, in the same place', async () => {
    renderCards(older)
    const place = picture()
    await pick(photo())
    expect(picture()).toHaveAttribute('src', older.thumbnail)
    expect(loader()).toBeInTheDocument()
    expect(buttons()).toEqual([])

    await prepared()
    expect(picture()).toHaveAttribute('src', 'blob:cut-1')

    await store()
    expect(picture()).toHaveAttribute('src', stored.thumbnail)
    // The browser keeps a picture until the next one has loaded only if both are of the same element
    expect(picture()).toBe(place)
    expect(loader()).toBeNull()
    expect(buttons()).toEqual(['Adjust', 'Change', 'Remove image'])
  })

  it('takes another file dropped while one uploads', async () => {
    renderCards()
    await upload()

    await drag()
    expect(within(card()).getByText('Drop it here to replace it')).toBeInTheDocument()
    await drop(photo())
    await prepared()

    expect(requests).toHaveLength(2)
    await store()
    expect(picture()).toHaveAttribute('src', stored.thumbnail)
  })

  it('when a first image fails, its cut faded, why, and how to go on', async () => {
    await failFirst()

    expect(picture()).toHaveAttribute('src', 'blob:cut-1')
    expect(picture()).toHaveAttribute('data-failed')
    expect(message()).toHaveTextContent(/^The image could not be uploaded\.$/)
    expect(button('Try again')).toHaveAccessibleDescription('The image could not be uploaded.')
    expect(buttons()).toEqual(['Change', 'Remove image', 'Try again'])

    await user.click(button('Try again'))
    expect(message()).toBeNull()
    expect(picture()).not.toHaveAttribute('data-failed')
    await store()
    expect(picture()).toHaveAttribute('src', stored.thumbnail)
  })

  it('when a replacement fails, the image that voters will get', async () => {
    await failReplacement()

    expect(picture()).toHaveAttribute('src', older.thumbnail)
    expect(picture()).not.toHaveAttribute('data-failed')
    expect(message()).toHaveTextContent('The new image could not be uploaded. The previous one is kept.')
    expect(buttons()).toEqual(['Adjust', 'Change', 'Remove image', 'Try again'])

    await user.click(button('Try again'))
    expect(picture()).toHaveAttribute('src', 'blob:cut-1')
  })

  describe.each([
    ['without an image', undefined, ''],
    ['with an image', older, ' The previous one is kept.'],
  ])('%s, when a file is not taken', (_, image, kept) => {
    it.each([
      ['another type', () => pick(pdf()), 'Only JPG or PNG images are accepted.'],
      ['too heavy', () => drop(heavyPhoto()), 'This file is over 25 MB. Choose a lighter one.'],
      ['several at once', () => drop(photo(), photo()), 'Upload one file at a time.'],
      [
        'damaged',
        async () => {
          await pick(photo())
          await damaged()
        },
        "This file can't be opened. It may be damaged. Choose another image.",
      ],
    ])('%s: what there was, and why', async (_, take, why) => {
      renderCards(image)
      const before = buttons()

      await take()

      expect(message().textContent).toBe(why + kept)
      expect(picture()?.getAttribute('src')).toBe(image?.thumbnail)
      expect(buttons()).toEqual(before)
      expect(requests).toHaveLength(0)
      expect(form.getValues('questions.0.options.1.image')).toEqual(image)
    })
  })

  it('changes nothing when nothing is dropped, such as an empty folder', async () => {
    renderCards()
    await pick(pdf())
    await drop()

    expect(message()).toHaveTextContent('Only JPG or PNG images are accepted.')
    expect(tile()).toBeInTheDocument()
  })

  it('goes on uploading when a wrong file is dropped meanwhile', async () => {
    renderCards()
    await upload()
    await drop(pdf())

    expect(message()).toHaveTextContent('Only JPG or PNG images are accepted.')
    expect(loader()).toBeInTheDocument()
    await store()
    expect(picture()).toHaveAttribute('src', stored.thumbnail)
  })

  it('gives one message at a time, the wrong file first, and "Try again" for as long as it can be', async () => {
    await failFirst()
    await drop(pdf())

    expect(within(card()).getAllByRole('alert')).toHaveLength(1)
    expect(message()).toHaveTextContent('Only JPG or PNG images are accepted.')

    await user.click(button('Try again'))
    expect(message()).toBeNull()
    await fail()
    expect(message()).toHaveTextContent('The image could not be uploaded.')
  })

  it.each([
    ['another file is picked', () => pick(photo())],
    ['the image is removed', () => user.click(button('Remove image'))],
  ])('forgets a wrong file when %s', async (_, act) => {
    renderCards(older)
    await pick(pdf())
    expect(message()).not.toBeNull()

    await act()

    expect(message()).toBeNull()
  })

  it('touches no other card', async () => {
    renderCards()
    await upload()
    const other = within(screen.getByTestId('A'))

    expect(other.getByRole('button', { name: /^Upload an image/ })).toBeInTheDocument()
    expect(other.getByRole('status')).toBeEmptyDOMElement()
  })

  it("keeps the option's texts, and what is being typed in them, through every change of the image", async () => {
    renderCards()
    const title = screen.getByRole('textbox', { name: 'Title of B' })
    await user.type(title, 'one ')
    await upload()
    await user.type(title, 'two ')
    await fail()
    await user.type(title, 'three ')
    await drop(photo())
    await prepared()
    await store()
    load(300, 225)
    await user.type(title, 'four')

    expect(screen.getByRole('textbox', { name: 'Title of B' })).toBe(title)
    expect(title).toHaveFocus()
    expect(title).toHaveValue('one two three four')
  })
})

describe('the note on a small image', () => {
  it.each([
    ['a cut of 400 px', 400, 300, false],
    ['a cut of 399 px', 399, 300, true],
    // Only 4:3 of it is seen: 333 px
    ['a wide image whose cut is under 400 px', 1000, 250, true],
    ['a tall image of 400 px', 400, 2000, false],
  ])('%s', (_, width, height, isSmall) => {
    renderCards(older)
    // Its size is 0 until it loads
    expect(smallNote()).toBeNull()

    load(width, height)

    expect(smallNote() !== null).toBe(isSmall)
  })

  it('comes too for a picture that had loaded before it could be listened to', () => {
    const size = vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320)
    const height = vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(240)
    const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)

    renderCards(older)

    expect(smallNote()).toBeInTheDocument()
    size.mockRestore()
    height.mockRestore()
    complete.mockRestore()
  })

  it('says nothing of a picture that could not be loaded, which has no size', () => {
    const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)

    renderCards(older)

    expect(smallNote()).toBeNull()
    complete.mockRestore()
  })

  it('gives way to an upload and to a message, and goes with its image', async () => {
    renderCards(older)
    load(300, 225)

    await pick(pdf())
    expect(message()).not.toBeNull()
    expect(smallNote()).toBeNull()

    await upload()
    load(300, 225)
    expect(message()).toBeNull()
    expect(smallNote()).toBeNull()

    await store()
    expect(smallNote()).toBeNull()
    load(800, 600)
    expect(smallNote()).toBeNull()
  })

  it('comes after the texts of the option', () => {
    renderCards(older)
    load(300, 225)

    const title = screen.getByRole('textbox', { name: 'Title of B' })
    expect(title.compareDocumentPosition(smallNote())).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})

describe('with a keyboard', () => {
  it('holds the focus while the first image uploads, then goes to "Adjust"', async () => {
    renderCards()
    tile().focus()

    await pick(photo())
    expect(group()).toHaveFocus()
    await prepared()
    expect(group()).toHaveFocus()

    await store()
    expect(button('Adjust')).toHaveFocus()
  })

  it('holds it from "Change" too, and goes to "Try again" when the upload fails', async () => {
    renderCards(older)
    button('Change').focus()

    await upload()
    expect(group()).toHaveFocus()

    await fail()
    expect(button('Try again')).toHaveFocus()
  })

  it('holds it from "Try again"', async () => {
    await failFirst()
    button('Try again').focus()

    await user.keyboard('{Enter}')
    expect(group()).toHaveFocus()

    await store()
    expect(button('Adjust')).toHaveFocus()
  })

  it('gives it back to the tile when the first file is damaged', async () => {
    renderCards()
    tile().focus()
    await pick(photo())

    await damaged()

    expect(tile()).toHaveFocus()
  })

  it.each([
    ['an image', async () => void renderCards(older)],
    ['an image that failed', failFirst],
  ])('goes to the tile after removing %s', async (_, prepareCard) => {
    await prepareCard()
    button('Remove image').focus()

    await user.keyboard('{Enter}')

    expect(tile()).toHaveFocus()
  })

  it('stays on "Change" when the file is not taken', async () => {
    renderCards(older)
    button('Change').focus()

    await pick(pdf())

    expect(button('Change')).toHaveFocus()
  })

  it.each([
    ['ends', store],
    ['fails', fail],
  ])('leaves it alone when the user has moved on and the upload %s', async (_, end) => {
    renderCards()
    tile().focus()
    await upload()
    const title = screen.getByRole('textbox', { name: 'Title of B' })
    await user.click(title)

    await end()

    expect(title).toHaveFocus()
  })

  it('does not take it when a file is dropped from elsewhere', async () => {
    renderCards()
    const title = screen.getByRole('textbox', { name: 'Title of B' })
    title.focus()

    await drop(photo())

    expect(title).toHaveFocus()
  })
})

describe('"Adjust"', () => {
  const cut = new File([], 'new cut')
  const adjusted = {
    default: older.default,
    thumbnail: stored.thumbnail,
    // An arrow moves the image by 2 % of the frame's width: 24 px up from the 140 it began at
    area: { x: 0, y: 0.0725, width: 1, height: 0.5625 },
  }
  let sizes: MockInstance<() => number>[]
  const dialog = () => screen.queryByRole('dialog', { name: 'Adjust the image' })
  const stage = () => within(dialog()).getByRole('group')
  const inDialog = (name: string) => within(dialog()).getByRole('button', { name })

  beforeEach(() => {
    storage.read.mockReset().mockReturnValue({ data: new Blob(), refetch: vi.fn() })
    prepareCut.mockReset().mockResolvedValue(cut)
    // The dialog gives the focus only to what takes some room
    sizes = (['offsetWidth', 'offsetHeight'] as const).map((side) =>
      vi.spyOn(HTMLElement.prototype, side, 'get').mockReturnValue(400)
    )
  })
  afterEach(() => sizes.forEach((size) => size.mockRestore()))

  /** Opens the dialog over an image of 1200 × 1600, whose automatic cut begins at 140 px. */
  const open = async () => {
    await user.click(button('Adjust'))
    const whole = stage().querySelector('img')
    Object.defineProperties(whole, { naturalWidth: { value: 1200 }, naturalHeight: { value: 1600 } })
    fireEvent.load(whole)
    await waitFor(() => expect(stage()).toHaveFocus())
  }
  const move = () => user.keyboard('{ArrowDown}')
  const save = async () => {
    await user.click(inDialog('Save'))
    await waitFor(() => expect(dialog()).toBeNull())
  }
  const cancel = async () => {
    await user.click(inDialog('Cancel'))
    await waitFor(() => expect(dialog()).toBeNull())
  }
  const storeCut = () => act(async () => requests.at(-1).resolve([stored.thumbnail]))

  it('opens the whole image that is stored', async () => {
    renderCards(older)
    await open()
    expect(storage.read).toHaveBeenLastCalledWith(older.default)
  })

  it('stores only the new cut, and keeps with it the part that was chosen', async () => {
    renderCards(older)
    await open()
    await move()
    await save()

    expect(storage.store).toHaveBeenCalledTimes(1)

    expect(storage.store).toHaveBeenCalledWith([cut], expect.any(AbortSignal))
    expect(picture()).toHaveAttribute('src', 'blob:cut-1')
    expect(loader()).toBeInTheDocument()
    expect(buttons()).toEqual([])

    await storeCut()
    expect(form.getValues('questions.0.options.1.image')).toEqual(adjusted)
    expect(buttons()).toEqual(['Adjust', 'Change', 'Remove image'])
  })

  it('stores nothing when nothing has been moved', async () => {
    renderCards(older)
    await open()
    await save()

    expect(storage.store).not.toHaveBeenCalled()
    expect(form.getValues('questions.0.options.1.image')).toEqual(older)
  })

  it('is there after a file that is not taken, whose message goes when it is pressed', async () => {
    renderCards(older)
    await pick(pdf())
    await open()
    await cancel()
    expect(message()).toBeNull()
  })

  it('works on the image that is kept when its replacement fails, and takes its place', async () => {
    await failReplacement()
    await open()
    expect(storage.read).toHaveBeenLastCalledWith(older.default)

    await move()
    await save()
    expect(within(card()).queryByRole('button', { name: 'Try again' })).toBeNull()
    await storeCut()
    expect(form.getValues('questions.0.options.1.image')).toMatchObject({ default: older.default })
  })

  it('leaves the message of a damaged file until there is another cut', async () => {
    renderCards(older)
    await pick(photo())
    await damaged()

    await open()
    await cancel()
    expect(message()).toHaveTextContent('It may be damaged')

    await open()
    await move()
    await save()
    expect(message()).toBeNull()
  })

  it('ignores a file dropped on its dialog, which the browser does not open either', async () => {
    renderCards(older)
    await open()
    const files = { dataTransfer: dataTransfer([photo()]) }

    await act(async () => fireEvent.dragEnter(stage(), files))
    expect(fireEvent.dragOver(stage(), files)).toBe(false)
    let isLeftToTheBrowser = true
    await act(async () => {
      isLeftToTheBrowser = fireEvent.drop(stage(), files)
    })
    await tick()

    expect(isLeftToTheBrowser).toBe(false)
    expect(within(card()).queryByText('Drop it here to replace it')).toBeNull()
    expect(prepare).not.toHaveBeenCalled()
    expect(dialog()).toBeInTheDocument()
  })

  it('goes on with its image when another one is stored for the option meanwhile', async () => {
    renderCards(older)
    await open()
    await act(async () => form.setValue('questions.0.options.1.image', stored))
    await move()
    await save()
    await storeCut()
    expect(form.getValues('questions.0.options.1.image').default).toBe(older.default)
  })

  describe('gives the focus', () => {
    it.each([
      ['Cancel', () => user.click(inDialog('Cancel'))],
      ['Escape', () => user.keyboard('{Escape}')],
    ])('back to itself after %s', async (_, leave) => {
      renderCards(older)
      await open()
      await leave()
      await waitFor(() => expect(button('Adjust')).toHaveFocus())
    })

    it('to the card while the cut uploads, and then back to itself', async () => {
      renderCards(older)
      await open()
      await move()
      await save()
      await waitFor(() => expect(group()).toHaveFocus())

      await storeCut()
      expect(button('Adjust')).toHaveFocus()
    })

    it('to "Try again" when the upload has failed before the dialog is gone', async () => {
      storage.store.mockRejectedValue(new Error('Failed to fetch'))
      renderCards(older)
      await open()
      await move()
      await save()
      await waitFor(() => expect(button('Try again')).toHaveFocus())
    })

    it('back to itself after a cancel, also when a cut saved before could not be stored', async () => {
      renderCards(older)
      await open()
      await move()
      await save()
      await fail()
      await open()
      await cancel()
      await waitFor(() => expect(button('Adjust')).toHaveFocus())
    })
  })
})

describe('with a screen reader', () => {
  it('names the group of each option, says nothing of the picture and hides the file input', () => {
    renderCards(older)

    expect(screen.getAllByRole('group').map((element) => element.getAttribute('aria-label'))).toEqual([
      'Image for option 1',
      'Image for option 2',
    ])
    expect(picture()).toHaveAttribute('alt', '')
    expect(fileInput()).toHaveAttribute('aria-hidden', 'true')
    expect(fileInput()).toHaveAttribute('tabindex', '-1')
    expect(group()).toHaveAttribute('tabindex', '-1')
  })

  it('says that the image is uploading, and that it is uploaded', async () => {
    renderCards(older)
    expect(status()).toBeEmptyDOMElement()

    await pick(photo())
    expect(status()).toHaveTextContent('Uploading the image')
    await prepared()
    expect(status()).toHaveTextContent('Uploading the image')

    await store()
    expect(status()).toHaveTextContent('Image uploaded')

    await user.click(button('Remove image'))
    expect(status()).toBeEmptyDOMElement()
  })

  it.each([
    ['fails', upload, fail],
    ['is damaged', () => pick(photo()), damaged],
  ])('does not say that it is uploaded when it %s', async (_, begin, end) => {
    renderCards(older)
    await begin()
    await end()

    expect(status()).toBeEmptyDOMElement()
    expect(message()).not.toBeNull()
  })

  it('says it again when the next file is not taken for the same reason', async () => {
    renderCards()
    await pick(pdf())
    const first = message()

    await pick(pdf())

    // A live region only speaks when something in it changes
    expect(first).not.toBeInTheDocument()
    expect(message()).toHaveTextContent('Only JPG or PNG images are accepted.')
  })

  // Without a layout no text takes any room, as on a narrow picture
  it.each(['Remove image', 'Change', 'Adjust'])('explains %s with a tooltip when it is only an icon', async (name) => {
    renderCards(older)
    await user.hover(button(name))
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent(name))
  })

  it('has no tooltip for a button whose text can be read', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40)
    renderCards(older)
    await user.hover(button('Change'))
    await user.hover(button('Adjust'))
    // Longer than a tooltip waits
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
    expect(screen.queryByRole('tooltip')).toBeNull()
    width.mockRestore()
  })
})
