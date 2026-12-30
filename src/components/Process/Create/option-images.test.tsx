import { onlineManager, type QueryClient } from '@tanstack/react-query'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { act, type ReactElement, type ReactNode } from 'react'
import { Link, Outlet, type Blocker } from 'react-router'
import type { MockInstance } from 'vitest'
import {
  cleanup,
  createTestMemoryRouter,
  createTestQueryClient,
  fireEvent,
  render,
  screen,
  TestRouterProvider,
  waitFor,
  within,
} from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { Routes } from '~routes'
import { votingProcessToForm } from './draft-mapping'
import ProcessCreate from './index'
import type { useOptionImage } from './OptionImages/useOptionImages'

// The whole wizard, with real dialogs and router
vi.setConfig({ testTimeout: 20_000 })

const api = vi.hoisted(() => ({ elections: { create: vi.fn(), update: vi.fn(), get: vi.fn() } }))
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({ client: api }),
}))

const auth = vi.hoisted(() => ({ bearedFetch: vi.fn() }))
vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: auth.bearedFetch, currentAddress: '0xorg' }),
}))

vi.mock('~queries/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/account')>()),
  useProfile: () => ({ data: { organizations: [{ role: 'admin', organization: { address: '0xorg' } }] } }),
}))

const toast = vi.hoisted(() => Object.assign(vi.fn(), { closeAll: vi.fn() }))
vi.mock('~components/Toast', () => ({
  ToastProvider: ({ children }: { children: ReactNode }) => children,
  useToast: () => toast,
}))

vi.mock('~components/AnalyticsProvider', () => ({ useAnalytics: () => ({ trackEvent: vi.fn() }) }))
vi.mock('~components/Editor', () => ({ default: () => null }))
vi.mock('./Sidebar', () => ({ CreateSidebar: () => null }))
vi.mock('./LiveStreamingInput', () => ({ LiveStreamingInput: () => null }))

vi.mock('./PublishReview/PublishDialog', () => ({
  PublishDialog: ({ processId, form, onPublished, onClose }: any) => (
    <div role='dialog' aria-label='Publish'>
      <p>{form.title}</p>
      <button onClick={() => onPublished(processId)}>Pay and publish</button>
      <button onClick={onClose}>Back</button>
    </div>
  ),
}))

// The real one, unless a test needs a state that a click cannot reach
const blocker = vi.hoisted(() => ({ instead: undefined as unknown }))
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return {
    ...actual,
    useBlocker: (shouldBlock: boolean) => {
      const real = actual.useBlocker(shouldBlock)
      return (blocker.instead as Blocker) ?? real
    },
  }
})

// Dragging measures boxes, and in jsdom they have no size: the tests drop by hand
type DragList = { ids: string[]; onDragEnd: (event: unknown) => void }
const dragLists = vi.hoisted(() => new Map<string, DragList>())
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>()
  const { useEffect, useId } = await import('react')
  const DndContext = (props: { onDragEnd: DragList['onDragEnd']; children: ReactElement<{ items: string[] }> }) => {
    const id = useId()
    dragLists.set(id, { ids: props.children.props.items, onDragEnd: props.onDragEnd })
    useEffect(() => () => void dragLists.delete(id), [id])
    return <actual.DndContext {...props} />
  }
  return { ...actual, DndContext }
})

// jsdom has no canvas
const prepare = vi.hoisted(() => vi.fn())
const prepareCut = vi.hoisted(() => vi.fn())
vi.mock('~utils/images/prepare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/images/prepare')>()),
  prepareOptionImage: prepare,
  prepareCut,
}))

// What the card of each option can do, by its place, for what these tests do without its buttons
const optionImages = vi.hoisted(() => new Map<string, ReturnType<typeof useOptionImage>>())
vi.mock('./OptionImages/useOptionImages', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./OptionImages/useOptionImages')>()
  const useObservedImage: typeof useOptionImage = (questionIndex, optionIndex) => {
    const optionImage = actual.useOptionImage(questionIndex, optionIndex)
    optionImages.set(`${questionIndex}.${optionIndex}`, optionImage)
    return optionImage
  }
  return { ...actual, useOptionImage: useObservedImage }
})

const createPath = '/admin/processes/create'
const draftId = '6650f0c0c0c0c0c0c0c0c0c0'

const draftQuestion = (title: string, options: string[], { extendedInfo = true, image = undefined } = {}) => ({
  title: { default: title },
  type: 'singlechoice',
  choices: options.map((option, value) => ({ title: { default: option }, value })),
  metadata: extendedInfo ? { choices: options.map((_, value) => ({ value, image })) } : {},
})

const draftWith = (...questions: ReturnType<typeof draftQuestion>[]) =>
  ({ title: { default: 'My vote' }, addOns: {}, questions }) as unknown as VotingProcessResponse

const older = { default: 'https://img.example/older-whole.jpg', thumbnail: 'https://img.example/older-cut.jpg' }
/** What storage answers to each upload, in the order they were sent. */
const storedImage = (upload: number) => ({
  default: `https://img.example/${upload}-whole.jpg`,
  thumbnail: `https://img.example/${upload}-cut.jpg`,
})

type StorageRequest = { body: FormData; signal: AbortSignal }
type Upload = { signal: AbortSignal; store: () => Promise<void>; fail: () => Promise<void> }
let uploads: Upload[]
let user: UserEvent
let sizes: MockInstance<() => number>[]

const openWizard = async (draft = draftWith(draftQuestion('Q1', ['A', 'B'])), queryClient?: QueryClient) => {
  api.elections.get.mockResolvedValue(draft)
  const router = createTestMemoryRouter(
    [
      {
        element: (
          <>
            <Link to='/elsewhere'>Elsewhere</Link>
            <Outlet />
          </>
        ),
        children: [
          { path: Routes.processes.create, element: <ProcessCreate /> },
          { path: Routes.dashboard.process, element: <p>The vote's page</p> },
          { path: '/elsewhere', element: <p>Another page</p> },
        ],
      },
    ],
    { initialEntries: [`${createPath}?draftId=${draftId}`] }
  )
  render(<TestRouterProvider router={router} />, { queryClient })
  await screen.findByDisplayValue('A')
  return router
}

/** The card of an option, found by its title wherever it is. The wizard behind a dialog is hidden from roles. */
const card = (option: string) => {
  const root = screen.getByDisplayValue(option).closest<HTMLElement>('[data-choice-card]')
  const button = (name: string) => within(root).getByRole('button', { name, hidden: true })
  return {
    root,
    picture: () => root.querySelector('img').getAttribute('src'),
    pick: () => user.upload(root.querySelector<HTMLInputElement>('input[type=file]'), new File(['x'], 'photo.png')),
    adjust: () => button('Adjust'),
    retry: () => button('Try again'),
    remove: () => user.click(button('Remove image')),
  }
}

/** Picks a file for an option and waits until it is being sent. */
const upload = async (option: string) => {
  const sent = uploads.length
  await card(option).pick()
  await waitFor(() => expect(uploads).toHaveLength(sent + 1))
  return uploads[sent]
}

/** Drops an item over another. The lists are as on the screen: the questions, then the options of each. */
const drop = async (list: number, from: number, over: number) => {
  const { ids, onDragEnd } = [...dragLists.values()][list]
  await act(async () => onDragEnd({ active: { id: ids[from] }, over: { id: ids[over] } }))
}

const adjustDialog = () => screen.queryByRole('dialog', { name: 'Adjust the image' })
const adjusting = (name: string) => within(adjustDialog()).getByRole('button', { name })
const stage = () => within(adjustDialog()).getByRole('group')

/** Opens the dialog that adjusts an option's image, whose whole is 1200 × 1600. */
const openAdjust = async (option: string) => {
  await user.click(card(option).adjust())
  await waitFor(() => expect(stage().querySelector('img')).not.toBeNull())
  const whole = stage().querySelector('img')
  Object.defineProperties(whole, { naturalWidth: { value: 1200 }, naturalHeight: { value: 1600 } })
  fireEvent.load(whole)
  await waitFor(() => expect(stage()).toHaveFocus())
}
const closeAdjust = async (name: 'Save' | 'Cancel') => {
  await user.click(adjusting(name))
  await waitFor(() => expect(adjustDialog()).not.toBeInTheDocument())
}
/** Where the image is behind the frame, as its style says. */
const framed = () => stage().querySelector('img').getAttribute('style')

/** Lets every answer, render and timer that is due go by. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)))

const titleInput = () => screen.getByPlaceholderText('Voting Process Title')
const publishButton = () => document.querySelector<HTMLButtonElement>('button[type=submit]')
const publish = () => user.click(publishButton())
const publishDialog = () => screen.queryByRole('dialog', { name: 'Publish' })
const leaveDialog = () => screen.queryByRole('dialog', { name: 'Unsaved Changes' })
const isInert = () => titleInput().closest('[inert]') !== null
const press = (name: string) => user.click(screen.getByRole('button', { name }))
/** Like the browser's own back button: nothing is clicked, so no field loses the focus and nothing is saved. */
const goElsewhere = (router: Awaited<ReturnType<typeof openWizard>>) => act(() => router.navigate('/elsewhere'))

/** Holds the next write of the draft until it is released. */
const holdNextSave = () => {
  const held = Promise.withResolvers<void>()
  api.elections.update.mockImplementationOnce(() => held.promise)
  return () => act(async () => held.resolve())
}

const saves = () => api.elections.update.mock.calls.length + api.elections.create.mock.calls.length
const imagesOf = (request: any) =>
  request.questions.map(({ metadata }: any) => metadata.choices?.map(({ image }: any) => image))
const lastSavedImages = () => imagesOf(api.elections.update.mock.lastCall[1])

beforeEach(() => {
  localStorage.clear()
  dragLists.clear()
  optionImages.clear()
  blocker.instead = undefined
  user = userEvent.setup()
  uploads = []
  toast.mockClear()
  toast.closeAll.mockClear()
  api.elections.create.mockReset().mockResolvedValue(draftId)
  api.elections.update.mockReset().mockResolvedValue(undefined)
  api.elections.get.mockReset()
  prepare.mockReset().mockImplementation(async () => ({ whole: new File([], 'whole'), cut: new File([], 'cut') }))
  prepareCut.mockReset().mockImplementation(async () => new File(['its new cut'], 'cut'))
  // The dialog that adjusts an image reads it back, and needs some room to draw it
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['the whole image']) }))
  sizes = (['offsetWidth', 'offsetHeight'] as const).map((side) =>
    vi.spyOn(HTMLElement.prototype, side, 'get').mockReturnValue(400)
  )
  URL.createObjectURL = () => 'blob:cut'
  URL.revokeObjectURL = () => {}
  auth.bearedFetch.mockReset().mockImplementation((path: string, { body, signal }: Partial<StorageRequest> = {}) => {
    if (path !== 'storage') return Promise.resolve(undefined)
    const answer = Promise.withResolvers<{ urls: string[] }>()
    const files = body.getAll('file').length
    const image = storedImage(uploads.length + 1)
    uploads.push({
      signal,
      // A cut can go alone, and is always the last
      store: () => act(async () => answer.resolve({ urls: [image.default, image.thumbnail].slice(-files) })),
      fail: () => act(async () => answer.reject(new Error('Network down'))),
    })
    return answer.promise
  })
  setReactProvidersMock({
    useOrganization: () => ({ organization: { address: '0xorg' } }),
    useClient: () => ({ client: api, connected: true }),
  })
  // A failed upload is logged on purpose; any other error still reaches the console
  const log = vi.mocked(console.error).getMockImplementation()
  vi.mocked(console.error).mockImplementation((...args: unknown[]) => {
    if (args[0] !== 'Error uploading image:') log(...args)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  sizes.forEach((size) => size.mockRestore())
})

describe('an image that is uploading ends in its own option', () => {
  const twoQuestions = () =>
    draftWith(draftQuestion('Q1', ['A', 'B', 'C']), draftQuestion('Q2', ['D', 'E'], { image: older }))

  it.each<[string, () => Promise<unknown>, unknown[][]]>([
    [
      'the options are reordered',
      () => drop(1, 1, 0),
      [
        [storedImage(1), undefined, undefined],
        [older, older],
      ],
    ],
    [
      'the questions are reordered',
      () => drop(0, 0, 1),
      [
        [older, older],
        [undefined, storedImage(1), undefined],
      ],
    ],
    [
      'an option before it is removed',
      () => user.click(within(card('A').root).getByRole('button', { name: 'Remove option' })),
      [
        [storedImage(1), undefined],
        [older, older],
      ],
    ],
    [
      'the extended information is switched off and on',
      async () => {
        const [extendedInfo] = screen.getAllByRole('checkbox', { name: 'Extended info' })
        await user.click(extendedInfo)
        expect(card('B').root.querySelector('img')).toBeNull()
        await user.click(extendedInfo)
      },
      [
        [undefined, storedImage(1), undefined],
        [older, older],
      ],
    ],
  ])('after %s', async (_, change, saved) => {
    await openWizard(twoQuestions())
    const image = await upload('B')

    await change()
    await image.store()

    expect(card('B').picture()).toBe(storedImage(1).thumbnail)
    await press('Save')
    await waitFor(() => expect(lastSavedImages()).toEqual(saved))
  })

  it('also when its card is not on the screen at that moment', async () => {
    await openWizard()
    const image = await upload('B')
    const extendedInfo = screen.getByRole('checkbox', { name: 'Extended info' })

    await user.click(extendedInfo)
    await image.store()
    await user.click(extendedInfo)

    expect(card('B').picture()).toBe(storedImage(1).thumbnail)
  })
})

it('shows the very cut that is sent, then the stored one, and saves both URLs in the order of the answer', async () => {
  const image = { whole: new File(['the whole image'], 'whole'), cut: new File(['its cut'], 'cut') }
  prepare.mockResolvedValueOnce(image)
  const shown = new Map<string, unknown>()
  URL.createObjectURL = (blob) => {
    shown.set('blob:the-cut', blob)
    return 'blob:the-cut'
  }
  await openWizard()
  const uploaded = await upload('A')

  expect(shown.get(card('A').picture())).toBe(image.cut)
  const { body } = auth.bearedFetch.mock.calls.find(([path]) => path === 'storage')[1]
  expect(body.getAll('file').map(({ size }: File) => size)).toEqual([image.whole.size, image.cut.size])

  await uploaded.store()
  expect(card('A').picture()).toBe(storedImage(1).thumbnail)
  await press('Save')
  await waitFor(() => expect(lastSavedImages()).toEqual([[storedImage(1), undefined]]))
})

describe('an adjusted image', () => {
  const area = { x: 0.25, y: 0.5, width: 0.5, height: 0.28125 }
  const adjusted = { ...older, area }

  const save = async () => {
    await closeAdjust('Save')
    // The cut goes alone
    const { body } = auth.bearedFetch.mock.lastCall[1]
    expect(body.getAll('file').map(({ size }: File) => size)).toEqual(['its new cut'.length])
    await uploads.at(-1).store()
  }
  const savedImage = async () => {
    const before = saves()
    await press('Save')
    await waitFor(() => expect(saves()).toBeGreaterThan(before))
    return lastSavedImages()[0][0]
  }

  it('is saved with its area over the same whole image, and is as it was when the draft is opened again', async () => {
    await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image: older })))
    await openAdjust('A')
    await user.click(adjusting('Zoom in'))
    act(() => stage().focus())
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}')
    const chosen = framed()
    await save()
    expect(card('A').picture()).toBe(storedImage(1).thumbnail)

    // The automatic cut is 1200 × 900 at 140 px. Zoomed by 1.2 around its middle, and moved by a tenth of its width
    const [x, y, width, height] = [0, 140 + 75 - 100, 1000, 750]
    const image = {
      default: older.default,
      thumbnail: storedImage(1).thumbnail,
      area: {
        x,
        y: expect.closeTo(y / 1600, 4),
        width: expect.closeTo(width / 1200, 4),
        height: expect.closeTo(height / 1600, 4),
      },
    }
    const saved = await savedImage()
    expect(saved).toStrictEqual(image)
    const { questions } = structuredClone(api.elections.update.mock.lastCall[1])
    cleanup()

    await openWizard(draftWith(...questions))
    expect(card('A').picture()).toBe(image.thumbnail)
    await openAdjust('A')
    const numbers = (style: string) => style.match(/-?[\d.]+(?=px)/g).map(Number)
    numbers(framed()).forEach((side, index) => expect(side).toBeCloseTo(numbers(chosen)[index], 0))
    await closeAdjust('Cancel')
    expect(await savedImage()).toStrictEqual(saved)
  })

  it('has no area any more once it is changed for another', async () => {
    await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image: adjusted })))

    await (await upload('A')).store()

    expect(await savedImage()).toStrictEqual(storedImage(1))
  })

  it('has a new cut and no area once it goes back to the automatic one', async () => {
    await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image: adjusted })))

    await openAdjust('A')
    await user.click(adjusting('Reset'))
    await save()

    expect(await savedImage()).toStrictEqual({ default: older.default, thumbnail: storedImage(1).thumbnail })
  })
})

it.each([
  ['that has just been stored', undefined, async () => (await upload('A')).store()],
  ['that failed', undefined, async () => (await upload('A')).fail()],
  ['whose replacement failed', older, async () => (await upload('A')).fail()],
  // Its options have no slot
  ['of a draft that was opened', older, async () => {}],
])('an image %s is not saved any more once it is removed', async (_, image, prepareCard) => {
  await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image })))
  await prepareCard()

  await card('A').remove()
  await press('Save')

  await waitFor(() => expect(lastSavedImages()).toEqual([[undefined, image]]))
})

describe('Publish', () => {
  it('waits for the images that are uploading, then goes on by itself with them', async () => {
    await openWizard()
    const first = await upload('A')
    const second = await upload('B')

    await publish()
    expect(publishButton()).toBeDisabled()
    expect(publishButton()).toHaveTextContent('Uploading images')
    await first.store()
    await settle()
    expect(publishDialog()).not.toBeInTheDocument()
    expect(isInert()).toBe(false)

    await second.store()
    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
    expect(lastSavedImages()).toEqual([[storedImage(1), storedImage(2)]])
  })

  it('waits as well for an image that is still being prepared', async () => {
    const prepared = Promise.withResolvers<{ whole: Blob; cut: Blob }>()
    prepare.mockReturnValueOnce(prepared.promise)
    await openWizard()
    await card('A').pick()

    await publish()
    await settle()
    expect(publishDialog()).not.toBeInTheDocument()

    await act(async () => prepared.resolve({ whole: new File([], 'whole'), cut: new File([], 'cut') }))
    await uploads[0].store()
    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
  })

  it('says that images are uploading only while it waits for them', async () => {
    await openWizard()
    const image = await upload('A')
    expect(publishButton()).toHaveTextContent(/^Publish$/)
    const release = holdNextSave()

    await publish()
    await image.store()

    // The draft is being written now
    expect(publishButton()).toBeDisabled()
    expect(publishButton()).not.toHaveTextContent('Uploading images')
    await release()
  })

  it('publishes what was typed while it waited, and the draft kept saving itself', async () => {
    await openWizard()
    const image = await upload('A')
    await publish()
    await settle()
    const before = saves()

    await user.type(titleInput(), ', edited')
    await user.tab()
    await waitFor(() => expect(saves()).toBeGreaterThan(before))
    expect(publishDialog()).not.toBeInTheDocument()
    await image.store()

    await waitFor(() => expect(publishDialog()).toHaveTextContent('My vote, edited'))
  })

  it('has an image that is stored while the form is validated', async () => {
    await openWizard()
    const image = await upload('A')

    // When the click returns, Publish has copied the form and nothing more
    await act(async () => {
      publishButton().click()
      await image.store()
    })

    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
    await settle()
    expect(publishDialog()).toBeInTheDocument()
    expect(lastSavedImages()).toEqual([[storedImage(1), undefined]])
  })

  it('validates again after waiting', async () => {
    await openWizard()
    const image = await upload('A')
    await publish()
    await user.clear(titleInput())

    await image.store()

    expect(await screen.findByText('This field is required')).toBeInTheDocument()
    await settle()
    expect(publishDialog()).not.toBeInTheDocument()
    expect(publishButton()).toBeEnabled()
  })

  it('goes on when the option that was uploading is removed', async () => {
    await openWizard(draftWith(draftQuestion('Q1', ['A', 'B', 'C'])))
    await upload('A')
    await publish()

    await user.click(within(card('A').root).getByRole('button', { name: 'Remove option' }))

    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
    expect(lastSavedImages()).toEqual([[undefined, undefined]])
  })

  it('does not wait for a question that no longer has extended information', async () => {
    await openWizard()
    await upload('A')
    await user.click(screen.getByRole('checkbox', { name: 'Extended info' }))

    await publish()

    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
    expect(lastSavedImages()).toEqual([undefined])
  })

  it('is not blocked by a file that was not taken', async () => {
    user = userEvent.setup({ applyAccept: false })
    await openWizard()
    const { root } = card('A')
    await user.upload(root.querySelector<HTMLInputElement>('input[type=file]'), new File(['x'], 'notes.pdf'))
    expect(await within(root).findByText('Only JPG or PNG images are accepted.')).toBeInTheDocument()

    await publish()

    await waitFor(() => expect(publishDialog()).toBeInTheDocument())
    expect(lastSavedImages()).toEqual([[undefined, undefined]])
  })

  describe('with an image that failed', () => {
    it('stops, says which one it is and takes the user to its "Try again"', async () => {
      const scrolled: Element[] = []
      Element.prototype.scrollIntoView = function () {
        scrolled.push(this)
      }
      await openWizard(draftWith(draftQuestion('Q1', ['A', 'B']), draftQuestion('Q2', ['C', 'D'])))
      await (await upload('B')).store()
      await (await upload('D')).fail()

      await publish()

      await waitFor(() => expect(card('D').retry()).toHaveFocus())
      expect(scrolled).toContain(card('D').retry())
      expect(toast).toHaveBeenCalledTimes(1)
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "It can't be published yet",
          description: 'The image for “D” was not uploaded. Try again or remove it.',
          type: 'error',
          duration: 8000,
        })
      )
      // Those before it are closed first
      expect(toast.closeAll.mock.invocationCallOrder[0]).toBeLessThan(toast.mock.invocationCallOrder[0])
      await settle()
      expect(publishDialog()).not.toBeInTheDocument()
      expect(isInert()).toBe(false)
      delete Element.prototype.scrollIntoView
    })

    it('stops as well when it fails while Publish waits, and publishes once it is tried again', async () => {
      await openWizard()
      const image = await upload('A')
      await publish()

      await image.fail()
      await waitFor(() => expect(card('A').retry()).toHaveFocus())
      expect(publishDialog()).not.toBeInTheDocument()
      expect(publishButton()).toBeEnabled()

      await user.click(card('A').retry())
      await publish()
      await uploads[1].store()
      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(lastSavedImages()).toEqual([[storedImage(2), undefined]])
    })

    it('publishes without it once it is removed', async () => {
      await openWizard()
      await (await upload('A')).fail()

      await card('A').remove()
      await publish()

      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(lastSavedImages()).toEqual([[undefined, undefined]])
    })

    it('publishes the previous image when only its replacement failed', async () => {
      await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image: older })))
      await (await upload('A')).fail()

      await publish()

      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(lastSavedImages()).toEqual([[older, older]])
    })

    it('ignores it in a question that no longer has extended information', async () => {
      await openWizard()
      await (await upload('A')).fail()
      await user.click(screen.getByRole('checkbox', { name: 'Extended info' }))

      await publish()

      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(toast).not.toHaveBeenCalled()
    })

    it('does not come before the errors of the form', async () => {
      await openWizard()
      await (await upload('A')).fail()
      await user.clear(titleInput())

      await publish()

      expect(await screen.findByText('This field is required')).toBeInTheDocument()
      await settle()
      expect(toast).not.toHaveBeenCalled()
    })
  })

  describe('while the draft is being written', () => {
    it('lets nothing be picked or typed, and stays busy, until the publish dialog opens', async () => {
      await openWizard()
      const image = await upload('A')
      await settle()
      const release = holdNextSave()
      await publish()
      expect(isInert()).toBe(false)

      await image.store()
      await settle()
      expect(isInert()).toBe(true)
      expect(publishButton()).toBeDisabled()
      expect(publishDialog()).not.toBeInTheDocument()

      await release()
      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(isInert()).toBe(true)

      await press('Back')
      await waitFor(() => expect(isInert()).toBe(false))
    })

    it('gives the page back when the write fails', async () => {
      await openWizard()
      await settle()
      api.elections.update.mockRejectedValue(new Error('Backend down'))
      vi.mocked(console.error).mockImplementation(() => {})

      await publish()

      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error saving draft' })))
      await waitFor(() => expect(isInert()).toBe(false))
      expect(publishDialog()).not.toBeInTheDocument()
    })
  })

  it("leaves for the vote's page once it is published", async () => {
    const router = await openWizard()
    const image = await upload('A')
    await publish()
    await image.store()
    await waitFor(() => expect(publishDialog()).toBeInTheDocument())

    await press('Pay and publish')

    expect(await screen.findByText("The vote's page")).toBeInTheDocument()
    expect(router.state.location.pathname).toContain(draftId)
  })

  // The system's file dialog can have been open since before the page went inert
  describe('with a file picked when the page is already inert', () => {
    const expectToPublishItFromTheEditor = async (image: Upload) => {
      await waitFor(() => expect(publishDialog()).not.toBeInTheDocument())
      await waitFor(() => expect(isInert()).toBe(false))
      await publish()
      await image.store()
      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(lastSavedImages()).toEqual([[storedImage(1), undefined]])
    }

    it('goes back to the editor from the publish dialog', async () => {
      await openWizard()
      await publish()
      await waitFor(() => expect(publishDialog()).toBeInTheDocument())

      await expectToPublishItFromTheEditor(await upload('A'))
    })

    it('goes back to the editor once the draft is written', async () => {
      await openWizard()
      await settle()
      const release = holdNextSave()
      await publish()
      await waitFor(() => expect(isInert()).toBe(true))
      const image = await upload('A')

      await release()
      await settle()

      await expectToPublishItFromTheEditor(image)
    })

    it('goes back to the editor too when the image is stored before the draft is written', async () => {
      await openWizard()
      await settle()
      const release = holdNextSave()
      await publish()
      await waitFor(() => expect(isInert()).toBe(true))
      await (await upload('A')).store()

      await release()
      await settle()

      expect(publishDialog()).not.toBeInTheDocument()
      await publish()
      await waitFor(() => expect(publishDialog()).toBeInTheDocument())
      expect(lastSavedImages()).toEqual([[storedImage(1), undefined]])
    })

    it('goes back to the editor too when the image fails before the draft is written', async () => {
      await openWizard()
      await settle()
      const release = holdNextSave()
      await publish()
      await waitFor(() => expect(isInert()).toBe(true))
      await (await upload('A')).fail()

      await release()
      await settle()

      expect(publishDialog()).not.toBeInTheDocument()
      expect(card('A').retry()).toBeEnabled()
    })
  })
})

describe('leaving while an image uploads', () => {
  it('asks, also right after the draft saved itself, and lets the user stay', async () => {
    const router = await openWizard()
    await user.type(titleInput(), ', edited')
    await user.tab()
    await waitFor(() => expect(saves()).toBeGreaterThan(0))
    await settle()
    const image = await upload('A')

    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())
    expect(router.state.location.pathname).toBe(createPath)

    await press('Cancel')
    await waitFor(() => expect(leaveDialog()).not.toBeInTheDocument())
    await image.store()
    expect(card('A').picture()).toBe(storedImage(1).thumbnail)
  })

  it('asks while Publish waits', async () => {
    const router = await openWizard()
    await upload('A')
    await publish()

    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))

    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())
    expect(router.state.location.pathname).toBe(createPath)
  })

  it('offers "Save and leave" when the upload ends, with the dialog still open, and saves the image', async () => {
    const router = await openWizard()
    await user.type(titleInput(), ', edited')
    await user.tab()
    await waitFor(() => expect(saves()).toBeGreaterThan(0))
    const image = await upload('A')
    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    const saveAndLeave = within(leaveDialog()).getByRole('button', { name: 'Uploading images' })
    expect(saveAndLeave).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Leave without saving' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()

    await image.store()
    await settle()
    expect(leaveDialog()).toBeInTheDocument()
    expect(saveAndLeave).toBeEnabled()
    expect(saveAndLeave).toHaveTextContent('Save and leave')

    await user.click(saveAndLeave)
    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'))
    expect(lastSavedImages()).toEqual([[storedImage(1), undefined]])
  })

  it('offers "Save and leave" as well when the upload fails', async () => {
    const router = await openWizard()
    const image = await upload('A')
    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    await image.fail()
    await press('Save and leave')

    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'))
  })

  // A save that does not have the image must not make leaving free for a while, as saves do
  describe('with a save that does not have the image', () => {
    it('asks when the save began before the upload and ended during it', async () => {
      const router = await openWizard()
      await settle()
      const release = holdNextSave()
      await user.type(titleInput(), ', edited')
      await user.tab()
      const image = await upload('A')

      await release()
      // Moving the focus saves too, and that save does have the image: held, it is not what is tested
      holdNextSave()
      await image.store()
      await goElsewhere(router)

      await waitFor(() => expect(leaveDialog()).toBeInTheDocument())
      await settle()
      expect(leaveDialog()).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(createPath)
    })

    it('keeps the dialog open when the save began during the upload and ended after it', async () => {
      const router = await openWizard()
      const image = await upload('A')
      await settle()
      const release = holdNextSave()
      await user.type(titleInput(), ', edited')
      await user.click(screen.getByRole('link', { name: 'Elsewhere' }))
      await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

      await image.store()
      await release()
      await settle()

      expect(leaveDialog()).toBeInTheDocument()
      await press('Save and leave')
      await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'))
      expect(lastSavedImages()).toEqual([[storedImage(1), undefined]])
    })
  })

  it('stops the upload of a question without extended information when the wizard closes', async () => {
    const router = await openWizard()
    const image = await upload('A')
    await user.click(screen.getByRole('checkbox', { name: 'Extended info' }))
    await user.tab()
    await settle()

    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'))
    expect(image.signal.aborted).toBe(true)
  })
})

describe('doing something else while Publish waits', () => {
  /** Once the form has been emptied nothing is written any more, and what was written before was not empty. */
  const expectNoBlankDraft = async (image: Upload) => {
    const before = saves()
    await image.store()
    await settle()
    expect(saves()).toBe(before)
    expect(api.elections.create).not.toHaveBeenCalled()
    api.elections.update.mock.calls.forEach(([, { title }]) => expect(title.default).toBe('My vote'))
    expect(publishDialog()).not.toBeInTheDocument()
  }

  it.each([
    ['Reset form', () => press('Reset form')],
    ['a link', () => user.click(screen.getByRole('link', { name: 'Elsewhere' }))],
  ])('ends the wait when its dialog opens: %s', async (_, openDialog) => {
    await openWizard()
    const image = await upload('A')
    await publish()

    await openDialog()
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())
    await press('Cancel')
    await waitFor(() => expect(leaveDialog()).not.toBeInTheDocument())
    await image.store()
    await settle()

    expect(publishDialog()).not.toBeInTheDocument()
    // The image is there, and Publish can be pressed again
    expect(card('A').picture()).toBe(storedImage(1).thumbnail)
    expect(publishButton()).toBeEnabled()
  })

  it('ends the wait when "Adjust" is pressed on another option', async () => {
    await openWizard(draftWith(draftQuestion('Q1', ['A', 'B'], { image: older })))
    const image = await upload('A')
    await publish()
    await waitFor(() => expect(publishButton()).toBeDisabled())

    await openAdjust('B')
    await image.store()
    await settle()
    expect(publishDialog()).not.toBeInTheDocument()

    // Nor once it is closed
    await closeAdjust('Cancel')
    await settle()
    expect(publishDialog()).not.toBeInTheDocument()
    expect(publishButton()).toBeEnabled()
  })

  it('"Reset form" writes nothing over the draft', async () => {
    const router = await openWizard()
    const image = await upload('A')
    await publish()
    await press('Reset form')
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    await press('Reset')
    expect(titleInput()).toHaveValue('')
    expect(image.signal.aborted).toBe(true)

    await expectNoBlankDraft(image)
    expect(leaveDialog()).not.toBeInTheDocument()
    // The form has let go of the draft
    expect(router.state.location.search).toBe('')
  })

  it('"Leave without saving" writes nothing over the draft', async () => {
    const router = await openWizard()
    const image = await upload('A')
    await publish()
    await user.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    await press('Leave without saving')
    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'))
    expect(image.signal.aborted).toBe(true)

    await expectNoBlankDraft(image)
  })
})

describe('the uploads and the values of the form', () => {
  it('drops them when leaving without saving for another draft, which keeps the wizard open', async () => {
    const router = await openWizard()
    const image = await upload('A')
    // The other draft is not read yet
    api.elections.get.mockReturnValue(new Promise(() => {}))
    await act(() => router.navigate(`${createPath}?draftId=another`))
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    await press('Leave without saving')

    await waitFor(() => expect(router.state.location.search).toBe('?draftId=another'))
    expect(titleInput()).toHaveValue('')
    expect(image.signal.aborted).toBe(true)
  })

  it('keeps them when "Leave without saving" does not get to leave', async () => {
    await openWizard()
    const image = await upload('A')
    // A navigation that is already on its way: there is nothing left to let go
    blocker.instead = { state: 'proceeding', location: { pathname: '/elsewhere', search: '', hash: '' } }
    await press('Reset form')
    await waitFor(() => expect(leaveDialog()).toBeInTheDocument())

    await press('Leave without saving')
    await image.store()

    expect(titleInput()).toHaveValue('My vote')
    expect(card('A').picture()).toBe(storedImage(1).thumbnail)
  })

  it('drops them, and stops Publish, when the draft is read again with other values', async () => {
    const queryClient = createTestQueryClient()
    const draft = draftWith(draftQuestion('Q1', ['A', 'B']))
    // Shown at once from the copy of an earlier visit, while it is read again
    queryClient.setQueryData(['draft', draftId], votingProcessToForm(draft))
    const read = Promise.withResolvers<VotingProcessResponse>()
    api.elections.get.mockReturnValueOnce(read.promise)
    await openWizard(draft, queryClient)
    const image = await upload('A')
    await publish()
    await settle()
    const before = saves()

    await act(async () => read.resolve({ ...draft, title: { default: 'Changed elsewhere' } } as VotingProcessResponse))
    await waitFor(() => expect(titleInput()).toHaveValue('Changed elsewhere'))
    await settle()

    expect(image.signal.aborted).toBe(true)
    expect(publishDialog()).not.toBeInTheDocument()
    expect(saves()).toBe(before)
  })

  it('keeps a failed upload when the network comes back, to try it again', async () => {
    await openWizard()
    await (await upload('A')).fail()
    // The draft has saved itself since it was read, so a second reading would bring something new
    api.elections.get.mockResolvedValue({ ...draftWith(draftQuestion('Q1', ['A', 'B'])), title: { default: 'Saved' } })

    act(() => onlineManager.setOnline(false))
    act(() => onlineManager.setOnline(true))
    await settle()

    await user.click(card('A').retry())
    await uploads[1].store()
    expect(card('A').picture()).toBe(storedImage(2).thumbnail)
    expect(titleInput()).toHaveValue('My vote')
  })
})
