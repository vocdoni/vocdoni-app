import { act, type ReactNode, useState } from 'react'
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'
import { render, screen, waitFor } from '~src/test-utils'
import { defaultProcessValues, defaultQuestion, type Option, type Process } from '../common'
import {
  OptionImagesProvider,
  retryButtonId,
  useOptionImage,
  useOptionImages,
  useShowMissingImage,
} from './useOptionImages'

type StoreImages = (images: Blob[], signal: AbortSignal) => Promise<string[]>

const storage = vi.hoisted(() => ({ store: undefined as unknown }))
vi.mock('~queries/storage', () => ({ useStoreImages: () => storage.store }))

// jsdom has no canvas
vi.mock('~utils/images/prepare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/images/prepare')>()),
  prepareOptionImage: async () => ({ whole: new File([], 'whole'), cut: new File([], 'cut') }),
}))

const stored = { default: 'https://img.example/whole.jpg', thumbnail: 'https://img.example/cut.jpg' }
const older = { default: 'https://img.example/older.jpg' }
/** What the dialog gives for `older`, and the image it makes of it. */
const newCut = { whole: older.default, cut: new File([], 'new-cut'), area: { x: 0, y: 0.1, width: 0.5, height: 0.5 } }
const adjusted = { ...older, thumbnail: 'https://img.example/new-cut.jpg', area: newCut.area }

let requests: (PromiseWithResolvers<string[]> & { images: Blob[]; signal: AbortSignal })[]
const send: StoreImages = (images, signal) => {
  const request = { ...Promise.withResolvers<string[]>(), images, signal }
  requests.push(request)
  return request.promise
}

let form: UseFormReturn<Process>
let wizard: ReturnType<typeof useOptionImages>
let wizardRenders: number

const Wizard = ({ questions, children }: { questions: Option[][]; children?: ReactNode }) => {
  form = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      questions: questions.map((options) => ({ ...defaultQuestion, extendedInfo: true, options })),
    },
  })
  wizard = useOptionImages(form)
  wizardRenders++
  return (
    <FormProvider {...form}>
      <OptionImagesProvider value={wizard.images}>{children}</OptionImagesProvider>
    </FormProvider>
  )
}

const Card = ({ question = 0, option = 0 }) => {
  const { image, slot, pick, adjust, beginAdjusting, retry, remove } = useOptionImage(question, option)
  return (
    <>
      <p>{`${slot.status}, ${image?.thumbnail ?? 'no image'}`}</p>
      <button onClick={() => pick(new File([], 'photo.png'))}>pick</button>
      <button
        onClick={() => {
          pick(new File([], 'one.png'))
          pick(new File([], 'two.png'))
        }}
      >
        pick twice
      </button>
      <button onClick={() => adjust(newCut)}>adjust</button>
      <button onClick={beginAdjusting}>begin adjusting</button>
      <button onClick={retry}>retry</button>
      <button onClick={remove}>remove</button>
    </>
  )
}

const renderWizard = (questions: Option[][] = [[{ option: 'A' }, { option: 'B' }]], children?: ReactNode) =>
  render(<Wizard questions={questions}>{children}</Wizard>)

const press = (name: string) => act(async () => screen.getByRole('button', { name }).click())

/** Picks a file for the first question's slots, as the card does, and gets its request. */
const upload = async (slotId: string) => {
  await act(async () => wizard.images.slots.pick(slotId, new File([], 'photo.png')))
  const request = requests.at(-1)
  return {
    signal: request.signal,
    store: () => act(async () => request.resolve([stored.default, stored.thumbnail])),
    fail: () => act(async () => request.reject(new Error('Network down'))),
  }
}

/** What a wait has given so far. */
const waitForImages = async () => {
  const result = { settled: 'waiting' as boolean | 'waiting' }
  await act(async () => void wizard.images.whenSettled().then((settled) => (result.settled = settled)))
  return result
}

beforeEach(() => {
  requests = []
  wizardRenders = 0
  storage.store = send
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:cut', revokeObjectURL: () => {} }))
  // The failed uploads of these tests are logged on purpose
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('useOptionImages', () => {
  it('stores each image in the options that hold its slot, wherever they are', async () => {
    renderWizard([[{ option: 'A' }], [{ option: 'B' }, { option: 'C', imageSlot: 'c' }]])
    const image = await upload('c')

    act(() => form.setValue('questions', form.getValues('questions').toReversed(), { shouldDirty: true }))
    await image.store()

    expect(form.getValues('questions').map(({ options }) => options.map((option) => option.image))).toEqual([
      [undefined, stored],
      [undefined],
    ])
  })

  it('drops the image of an option that is gone', async () => {
    renderWizard([[{ option: 'A' }, { option: 'B', imageSlot: 'b' }]])
    const image = await upload('b')

    act(() => form.setValue('questions.0.options', [{ option: 'A' }]))
    await image.store()

    expect(form.getValues('questions.0.options')).toEqual([{ option: 'A' }])
  })

  it('marks the form as changed when an image is stored', async () => {
    renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    // As the wizard does: RHF only follows what is read
    expect(form.formState.isDirty).toBe(false)
    const image = await upload('a')

    await image.store()

    expect(form.formState.isDirty).toBe(true)
  })

  // The session's token and the organization can change while the wizard is open
  it('sends with the latest way to store', async () => {
    const view = renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    const latest = vi.fn<StoreImages>(send)
    storage.store = latest
    view.rerender(<Wizard questions={[]} />)

    await upload('a')

    expect(latest).toHaveBeenCalledTimes(1)
  })

  it('lets go of every upload when the wizard closes', async () => {
    const view = renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    const image = await upload('a')
    const wait = await waitForImages()

    view.unmount()
    await act(async () => {})

    expect(image.signal.aborted).toBe(true)
    expect(wait.settled).toBe(false)
  })

  it('gives the same images on every render', async () => {
    const view = renderWizard()
    const { images } = wizard

    view.rerender(<Wizard questions={[]} />)

    expect(wizard.images).toBe(images)
  })

  it('works under StrictMode, which runs every effect twice', async () => {
    render(
      <Wizard questions={[[{ option: 'A' }]]}>
        <Card />
      </Wizard>,
      { reactStrictMode: true }
    )

    await press('pick')
    expect(wizard.isUploading).toBe(true)
    await act(async () => requests[0].resolve([stored.default, stored.thumbnail]))

    expect(wizard.isUploading).toBe(false)
    expect(screen.getByText(`idle, ${stored.thumbnail}`)).toBeInTheDocument()
  })
})

describe('isUploading', () => {
  it('is true from the pick until the image is stored, and renders the wizard only then', async () => {
    renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    void form.formState.isDirty
    expect(wizard.isUploading).toBe(false)

    const before = wizardRenders
    const image = await upload('a')
    expect(wizard.isUploading).toBe(true)
    expect(wizardRenders).toBe(before + 1)

    act(() => form.setValue('questions.0.options.0.option', 'Typed'))
    expect(wizardRenders).toBe(before + 1)

    await image.store()
    expect(wizard.isUploading).toBe(false)
  })

  it('follows the form: only the options of a question with extended information count', async () => {
    renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    await upload('a')

    act(() => form.setValue('questions.0.extendedInfo', false))
    expect(wizard.isUploading).toBe(false)

    act(() => form.setValue('questions.0.extendedInfo', true))
    expect(wizard.isUploading).toBe(true)

    act(() => form.setValue('questions', []))
    expect(wizard.isUploading).toBe(false)
  })
})

describe('whenSettled', () => {
  const uploading = async () => {
    renderWizard([[{ option: 'A', imageSlot: 'a' }], [{ option: 'B', imageSlot: 'b' }]])
    return [await upload('a'), await upload('b')]
  }

  it('is true at once when nothing is uploading', async () => {
    renderWizard()
    expect((await waitForImages()).settled).toBe(true)
  })

  it('waits for the last upload, whether it is stored or fails', async () => {
    const [first, second] = await uploading()
    const wait = await waitForImages()

    await first.store()
    expect(wait.settled).toBe('waiting')

    await second.fail()
    expect(wait.settled).toBe(true)
  })

  it('has the image in the form by the time it ends', async () => {
    renderWizard([[{ option: 'A', imageSlot: 'a' }]])
    const image = await upload('a')
    let found: unknown
    await act(async () => {
      void wizard.images.whenSettled().then(() => (found = form.getValues('questions.0.options.0.image')))
    })

    await image.store()

    expect(found).toEqual(stored)
  })

  it('ends as well when the options that were uploading no longer count', async () => {
    await uploading()
    const wait = await waitForImages()

    act(() => form.setValue('questions.0.extendedInfo', false))
    expect(wait.settled).toBe('waiting')

    await act(async () => form.setValue('questions', form.getValues('questions').slice(0, 1)))
    expect(wait.settled).toBe(true)
  })

  it('is false for every wait that is stopped, and the uploads go on', async () => {
    const [first] = await uploading()
    const waits = [await waitForImages(), await waitForImages()]

    await act(async () => wizard.images.stopWaiting())

    expect(waits.map(({ settled }) => settled)).toEqual([false, false])
    expect(first.signal.aborted).toBe(false)
    expect(wizard.isUploading).toBe(true)
  })

  // Otherwise whoever waits would go on with a form that is about to be emptied
  it('is false when everything is cleared', async () => {
    const [first] = await uploading()
    const wait = await waitForImages()

    await act(async () => wizard.images.clear())

    expect(wait.settled).toBe(false)
    expect(first.signal.aborted).toBe(true)
    expect(wizard.isUploading).toBe(false)
  })
})

describe('firstMissing', () => {
  it('is the first option whose image failed and that has no other', async () => {
    renderWizard([
      [{ option: 'Fine' }, { option: 'Kept', image: older, imageSlot: 'kept' }],
      [{ option: 'Hidden', imageSlot: 'hidden' }],
      [
        { option: 'Uploading', imageSlot: 'uploading' },
        { option: 'Missing', imageSlot: 'missing' },
      ],
      [{ option: 'Also missing', imageSlot: 'also' }],
    ])
    act(() => form.setValue('questions.1.extendedInfo', false))
    for (const slotId of ['kept', 'hidden', 'also', 'missing']) await (await upload(slotId)).fail()
    await upload('uploading')

    expect(wizard.images.firstMissing()).toEqual({
      questionIndex: 2,
      optionIndex: 1,
      slotId: 'missing',
      title: 'Missing',
    })
  })

  it('is undefined when there is none', () => {
    renderWizard()
    expect(wizard.images.firstMissing()).toBeUndefined()
  })
})

describe('useShowMissingImage', () => {
  // The upload may have failed at this very moment
  it('takes the user to a "Try again" that is not on the screen yet', async () => {
    const Publish = () => {
      const [failed, setFailed] = useState(false)
      const showMissingImage = useShowMissingImage()
      const publish = () => {
        showMissingImage({ questionIndex: 0, optionIndex: 0, slotId: 'a', title: 'A' })
        setFailed(true)
      }
      return (
        <>
          <button onClick={publish}>publish</button>
          {failed && <button id={retryButtonId('a')}>Try again</button>}
        </>
      )
    }
    render(<Publish />)

    await press('publish')

    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus())
  })
})

describe('useOptionImage', () => {
  it('says so when there is no provider', () => {
    const Orphan = () => {
      const orphan = useForm<Process>({ defaultValues: defaultProcessValues })
      return (
        <FormProvider {...orphan}>
          <Card />
        </FormProvider>
      )
    }
    expect(() => render(<Orphan />)).toThrow('useOptionImage must be used within an OptionImagesProvider')
  })

  it('gives the option a slot with its first file, and keeps it for the next ones', async () => {
    renderWizard(undefined, <Card option={1} />)

    await press('pick twice')
    const [untouched, picked] = form.getValues('questions.0.options')
    expect(untouched.imageSlot).toBeUndefined()
    expect(picked.imageSlot).toEqual(expect.any(String))
    // One slot for both files: only the last one is sent
    expect(requests).toHaveLength(1)
    expect(screen.getByText('uploading, no image')).toBeInTheDocument()

    await press('pick')
    expect(form.getValues('questions.0.options.1.imageSlot')).toBe(picked.imageSlot)
  })

  it('marks the form as changed as soon as a file is picked', async () => {
    renderWizard(undefined, <Card />)
    expect(form.formState.isDirty).toBe(false)

    await press('pick')

    expect(form.formState.isDirty).toBe(true)
  })

  it('retries a failed upload', async () => {
    renderWizard(undefined, <Card />)
    await press('pick')
    await act(async () => requests[0].reject(new Error('Network down')))
    expect(screen.getByText('failed, no image')).toBeInTheDocument()

    await press('retry')
    await act(async () => requests[1].resolve([stored.default, stored.thumbnail]))

    expect(screen.getByText(`idle, ${stored.thumbnail}`)).toBeInTheDocument()
  })

  it('removes the image, and the upload that was to replace it', async () => {
    renderWizard([[{ option: 'A', image: stored }]], <Card />)
    expect(form.formState.isDirty).toBe(false)
    await press('pick')

    await press('remove')

    expect(screen.getByText('idle, no image')).toBeInTheDocument()
    expect(requests[0].signal.aborted).toBe(true)
    expect(form.getValues('questions.0.options.0.image')).toBeUndefined()
  })

  // A reopened draft has images and no slots
  it('removes an image that was never uploaded here, and marks the form as changed', async () => {
    renderWizard([[{ option: 'A', image: stored }]], <Card />)
    expect(form.formState.isDirty).toBe(false)

    await press('remove')

    expect(screen.getByText('idle, no image')).toBeInTheDocument()
    expect(form.formState.isDirty).toBe(true)
  })

  // A copy of the form stays in the draft's query, with the ids of a wizard that has closed
  it('shows a slot this wizard does not know as an idle one, and can use it', async () => {
    renderWizard([[{ option: 'A', imageSlot: 'from-before' }]], <Card />)
    expect(screen.getByText('idle, no image')).toBeInTheDocument()

    await press('pick')

    expect(screen.getByText('uploading, no image')).toBeInTheDocument()
    expect(form.getValues('questions.0.options.0.imageSlot')).toBe('from-before')
  })

  describe('adjust', () => {
    // A reopened draft has images and no slots
    it('stores a new cut of an image that was never uploaded here, and marks the form as changed', async () => {
      renderWizard([[{ option: 'A' }, { option: 'B', image: older }]], <Card option={1} />)
      expect(form.formState.isDirty).toBe(false)

      await press('adjust')
      expect(screen.getByText('uploading, no image')).toBeInTheDocument()
      expect(form.formState.isDirty).toBe(true)
      expect(requests[0].images).toEqual([newCut.cut])

      await act(async () => requests[0].resolve([adjusted.thumbnail]))
      expect(screen.getByText(`idle, ${adjusted.thumbnail}`)).toBeInTheDocument()
      const [untouched, option] = form.getValues('questions.0.options')
      expect(untouched).toEqual({ option: 'A' })
      expect(option).toStrictEqual({ option: 'B', image: adjusted, imageSlot: expect.any(String) })
    })

    it('uses the slot of the files that are picked', async () => {
      renderWizard([[{ option: 'A', image: older }]], <Card />)
      await press('adjust')
      const { imageSlot } = form.getValues('questions.0.options.0')

      await press('pick')

      expect(form.getValues('questions.0.options.0.imageSlot')).toBe(imageSlot)
      expect(requests[0].signal.aborted).toBe(true)
    })

    it('leaves the image as it was when it fails, which does not stop Publish, and can be retried', async () => {
      renderWizard([[{ option: 'A', image: stored }]], <Card />)
      await press('adjust')
      await act(async () => requests[0].reject(new Error('Network down')))

      expect(screen.getByText(`failed, ${stored.thumbnail}`)).toBeInTheDocument()
      expect(form.getValues('questions.0.options.0.image')).toEqual(stored)
      expect(wizard.images.firstMissing()).toBeUndefined()

      await press('retry')
      await act(async () => requests[1].resolve([adjusted.thumbnail]))
      expect(form.getValues('questions.0.options.0.image')).toStrictEqual(adjusted)
    })

    it('leaves nothing of the area in the image that replaces it', async () => {
      renderWizard([[{ option: 'A', image: adjusted }]], <Card />)
      await press('pick')

      await act(async () => requests[0].resolve([stored.default, stored.thumbnail]))

      expect(form.getValues('questions.0.options.0.image')).toStrictEqual(stored)
    })

    it('makes a copy of the form outdated once it is stored', async () => {
      renderWizard([[{ option: 'A', image: older }]], <Card />)
      const copy = structuredClone(form.getValues())
      await press('adjust')
      expect(wizard.images.isOutdated(copy)).toBe(false)

      await act(async () => requests[0].resolve([adjusted.thumbnail]))

      expect(wizard.images.isOutdated(copy)).toBe(true)
    })
  })

  // Publish would open its dialog, and save, behind the one that adjusts
  it('ends every wait for the images when an adjustment begins, and the uploads go on', async () => {
    renderWizard([[{ option: 'A', image: older }], [{ option: 'B', imageSlot: 'b' }]], <Card />)
    const image = await upload('b')
    const wait = await waitForImages()

    await press('begin adjusting')
    expect(wait.settled).toBe(false)
    expect(image.signal.aborted).toBe(false)

    await image.store()
    expect(wait.settled).toBe(false)
    expect(form.getValues('questions.1.options.0.image')).toEqual(stored)
  })
})
