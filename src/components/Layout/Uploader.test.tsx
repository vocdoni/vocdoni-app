import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'
import { api } from '~components/Auth/api'
import { act, fireEvent, render, screen } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { DamagedImageError } from '~utils/images/prepare'
import { AvatarUploader } from './Uploader'

// jsdom has no canvas
const prepareLogo = vi.hoisted(() => vi.fn())
vi.mock('~utils/images/prepare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/images/prepare')>()),
  prepareLogo,
}))

vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => getAuthMock() }))

const toast = vi.hoisted(() => vi.fn())
vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => toast,
}))

type Values = { avatar: string; name: string }
type Request = { body: FormData; signal: AbortSignal } & PromiseWithResolvers<Response>

const older = 'https://img.example/older.png'
const newer = 'https://img.example/newer.png'

const photo = () => new File(['x'], 'IMG_1234 Anna.png', { type: 'image/png' })
const pdf = () => new File(['x'], 'notes.pdf', { type: 'application/pdf' })
const heavyPhoto = () => Object.defineProperty(photo(), 'size', { value: 25_000_001 })
const resized = new Blob(['resized'], { type: 'image/png' })

const onSave = vi.fn()
let form: UseFormReturn<Values>
/** What ends the preparation of each file, and each request sent, in the order they began. */
let preparations: PromiseWithResolvers<Blob>[]
let requests: Request[]

const OrganizationForm = ({ logo = '', hasUploader = true }: { logo?: string; hasUploader?: boolean }) => {
  form = useForm<Values>({ defaultValues: { avatar: logo, name: 'Vocdoni' } })
  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit((values) => onSave(values))}>
        {hasUploader && <AvatarUploader />}
        <button type='submit'>Save</button>
      </form>
    </FormProvider>
  )
}

const logo = () => form.getValues('avatar')
const fileInput = () => screen.getByLabelText<HTMLInputElement>('Logo/Avatar', { selector: 'input' })
const loader = () => document.querySelector('.chakra-spinner')
const message = () => screen.queryByRole('alert')?.textContent

/** Runs it, and waits for the dropzone to have read the files: it does so on its own time. */
const settle = (action: () => void) =>
  act(async () => {
    action()
    await new Promise((resolve) => setTimeout(resolve))
  })

const pick = (...files: File[]) => settle(() => fireEvent.change(fileInput(), { target: { files } }))
const drop = (dataTransfer: object) =>
  settle(() => fireEvent.drop(fileInput().parentElement, { dataTransfer: { types: ['Files'], ...dataTransfer } }))

const prepared = (index = preparations.length - 1) => settle(() => preparations[index].resolve(resized))
const damaged = () => settle(() => preparations.at(-1).reject(new DamagedImageError()))
const answer = (url: string, index = requests.length - 1) =>
  settle(() => requests[index].resolve(new Response(JSON.stringify({ urls: [url] }))))
const fail = (index = requests.length - 1) =>
  settle(() => requests[index].resolve(new Response('{"error":"no space left"}', { status: 500 })))

/** Everything the form has saved after pressing its button. */
const save = async () => {
  await settle(() => screen.getByRole('button', { name: 'Save' }).click())
  return onSave.mock.calls
}

const upload = async () => {
  await pick(photo())
  await prepared()
}

beforeEach(() => {
  toast.mockReset()
  onSave.mockReset()
  preparations = []
  requests = []
  prepareLogo.mockReset().mockImplementation(() => {
    const preparation = Promise.withResolvers<Blob>()
    preparations.push(preparation)
    return preparation.promise
  })
  // Like the browser's, it sends nothing if it was aborted before. Once sent, its answer may already be on its way
  vi.stubGlobal('fetch', async (_: string, { body, signal }: { body: FormData; signal: AbortSignal }) => {
    signal.throwIfAborted()
    const request = { body, signal, ...Promise.withResolvers<Response>() }
    requests.push(request)
    return request.promise
  })
  setAuthMock({ bearedFetch: api })
  setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
  // A failed upload is logged on purpose; any other error still reaches the console
  const log = vi.mocked(console.error).getMockImplementation()
  vi.mocked(console.error).mockImplementation((...args: unknown[]) => {
    if (args[0] !== 'Error uploading the logo:') log(...args)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AvatarUploader', () => {
  it('stores the resized logo with its organization, and never the name of the file', async () => {
    render(<OrganizationForm />)
    const file = photo()
    await pick(file)
    expect(prepareLogo).toHaveBeenCalledWith(file)
    expect(loader()).toBeInTheDocument()

    await prepared()
    expect(loader()).toBeInTheDocument()
    expect(
      [...requests[0].body.entries()].map(([field, value]) =>
        value instanceof File ? [field, value.name, value.size] : [field, value]
      )
    ).toEqual([
      ['orgAddress', '0xorg'],
      ['file', 'image.png', resized.size],
    ])

    await answer(newer)
    expect(logo()).toBe(newer)
    expect(message()).toBeUndefined()
    expect(toast.mock.calls).toEqual([[expect.objectContaining({ title: 'Image uploaded', type: 'success' })]])
  })

  it('offers to remove the logo there is, and then to upload another', async () => {
    render(<OrganizationForm logo={older} />)
    expect(screen.queryByRole('button', { name: 'Upload Image' })).toBeNull()

    await settle(() => screen.getByRole('button', { name: 'Remove avatar' }).click())

    expect(logo()).toBe('')
    expect(screen.getByRole('button', { name: 'Upload Image' })).toBeInTheDocument()
  })

  describe('says why there is no logo, and lets the form be saved', () => {
    it.each<[string, () => Promise<void>, string]>([
      ['another type of file', () => pick(pdf()), 'Only JPG or PNG images are accepted.'],
      ['too heavy', () => pick(heavyPhoto()), 'This file is over 25 MB. Choose a lighter one.'],
      ['several files', () => pick(photo(), photo()), 'Upload one file at a time.'],
      ['an image with another type of file', () => pick(photo(), pdf()), 'Upload one file at a time.'],
      [
        'damaged',
        async () => {
          await pick(photo())
          await damaged()
        },
        "This file can't be opened. It may be damaged. Choose another image.",
      ],
    ])('%s: sends nothing', async (_, take, why) => {
      render(<OrganizationForm />)
      await take()
      // In case it was being prepared after all
      await settle(() => preparations.forEach(({ resolve }) => resolve(resized)))

      expect(message()).toBe(why)
      expect(loader()).toBeNull()
      expect(requests).toHaveLength(0)
      expect(await save()).toEqual([[{ avatar: '', name: 'Vocdoni' }]])
    })

    it('not stored: the message is ours, not that of the API', async () => {
      render(<OrganizationForm />)
      await upload()
      await fail()

      expect(message()).toBe('The image could not be uploaded.')
      expect(loader()).toBeNull()
      expect(toast).not.toHaveBeenCalled()
      expect(await save()).toEqual([[{ avatar: '', name: 'Vocdoni' }]])
    })
  })

  it('forgets what went wrong as soon as there is another file', async () => {
    render(<OrganizationForm />)
    await upload()
    await fail()

    await pick(photo())
    expect(message()).toBeUndefined()
    await prepared()
    await answer(newer)
    expect(logo()).toBe(newer)
  })

  it('changes nothing when nothing is dropped, such as an empty folder', async () => {
    render(<OrganizationForm />)
    await pick(pdf())
    await drop({ files: [] })
    expect(message()).toBe('Only JPG or PNG images are accepted.')

    await upload()
    await drop({ files: [] })
    expect(loader()).toBeInTheDocument()
    await answer(newer)
    expect(logo()).toBe(newer)
  })

  describe('only counts the newest file', () => {
    it('while the one before it is prepared, which is never sent', async () => {
      render(<OrganizationForm />)
      await pick(photo())
      await pick(photo())

      await prepared(0)
      expect(requests).toHaveLength(0)
      expect(loader()).toBeInTheDocument()

      await prepared(1)
      await answer(newer)
      expect(logo()).toBe(newer)
    })

    it('while the one before it is sent, whose request is aborted and whose answer is late', async () => {
      render(<OrganizationForm />)
      await upload()
      await upload()
      expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, false])

      await answer(older, 0)
      expect(logo()).toBe('')
      expect(loader()).toBeInTheDocument()

      await answer(newer, 1)
      expect(logo()).toBe(newer)
      expect(toast).toHaveBeenCalledTimes(1)
    })

    it('and says nothing of the failure of the one before it', async () => {
      render(<OrganizationForm />)
      await upload()
      await pick(photo())
      await fail(0)

      expect(message()).toBeUndefined()
      expect(loader()).toBeInTheDocument()
    })

    it('also when it is not taken', async () => {
      render(<OrganizationForm />)
      await upload()
      await pick(pdf())
      expect(requests[0].signal.aborted).toBe(true)
      expect(loader()).toBeNull()

      await answer(older)
      expect(logo()).toBe('')
      expect(message()).toBe('Only JPG or PNG images are accepted.')
    })
  })

  it('keeps a logo stored while a newer file was still being read, if that one fails', async () => {
    render(<OrganizationForm />)
    await upload()
    // A folder with one image counts as that image, and takes a while to be read
    const read = Promise.withResolvers<File>()
    const entries = [[{ file: (done: (file: File) => void) => read.promise.then(done) }], []]
    const folder = {
      isDirectory: true,
      createReader: () => ({ readEntries: (done: (batch: object[]) => void) => done(entries.shift()) }),
    }
    await drop({ items: [{ kind: 'file', webkitGetAsEntry: () => folder }] })
    await answer(older)
    expect(logo()).toBe(older)

    await settle(() => read.resolve(photo()))
    await prepared()
    await fail()

    expect(logo()).toBe(older)
    expect(message()).toBe('The new image could not be uploaded. The previous one is kept.')
  })

  describe('writes nothing once it is gone', () => {
    it('while it prepared a file, which is never sent', async () => {
      const { rerender } = render(<OrganizationForm />)
      await pick(photo())
      rerender(<OrganizationForm hasUploader={false} />)
      await prepared()

      expect(requests).toHaveLength(0)
      expect(logo()).toBe('')
    })

    it('while it sent one, whose request is aborted and whose answer is late', async () => {
      const { rerender } = render(<OrganizationForm />)
      await upload()
      rerender(<OrganizationForm hasUploader={false} />)
      expect(requests[0].signal.aborted).toBe(true)

      await answer(newer)
      expect(logo()).toBe('')
      expect(toast).not.toHaveBeenCalled()
    })
  })
})
