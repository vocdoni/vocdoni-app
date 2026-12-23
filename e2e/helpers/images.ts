import type { Locator, Page } from '@playwright/test'

/** An option's card in the create wizard, `option` counted from 1: its image, what happened to it, and its buttons. */
export const optionImage = (page: Page, option: number): Locator =>
  page.getByRole('group', { name: `Image for option ${option}`, exact: true })

/**
 * A portrait photo larger than anything the app stores: 1800 x 2400. The browser draws it as a real JPEG, so the
 * repository holds no picture. Each `color` is another file.
 */
const portraitPhoto = async (page: Page, color: string) => {
  const dataUrl = await page.evaluate((color) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 2400
    const context = canvas.getContext('2d')
    const light = context.createLinearGradient(0, 0, canvas.width, canvas.height)
    light.addColorStop(0, 'white')
    light.addColorStop(1, color)
    context.fillStyle = light
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg')
  }, color)
  return { name: `${color}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') }
}

/** Gives an option without an image a photo, through its button and the browser's file dialog. */
export const pickPhoto = async (card: Locator, color: string): Promise<void> => {
  const page = card.page()
  const photo = await portraitPhoto(page, color)
  const [dialog] = await Promise.all([
    page.waitForEvent('filechooser'),
    card.getByRole('button', { name: /^Upload an image/ }).click(),
  ])
  await dialog.setFiles(photo)
}

// By its path: the app adds the language to every call as a query
const isStorage = (url: URL): boolean => url.pathname === '/storage'

/** The page's next upload is lost on its way, as when the connection drops. The ones after it get through. */
export const loseNextUpload = async (page: Page): Promise<void> => {
  await page.route(isStorage, (route) => route.abort('connectionfailed'), { times: 1 })
}

export type Upload = {
  /** The fields of the form that was sent, in order: a text's value, or the name a file was given. */
  fields: [name: string, value: string][]
  /** Where each file is stored. */
  urls: string[]
}

/** Runs an action that uploads, and waits for the answer. */
export const uploadOf = async (page: Page, action: () => Promise<void>): Promise<Upload> => {
  // The browser reports the body of a request with files only when the request is intercepted
  await page.route(isStorage, (route) => route.continue(), { times: 1 })
  const [response] = await Promise.all([
    page.waitForResponse((response) => isStorage(new URL(response.url()))),
    action(),
  ])

  const request = response.request()
  const form = await new Response(request.postData(), {
    headers: { 'Content-Type': request.headers()['content-type'] },
  }).formData()
  const fields: Upload['fields'] = []
  form.forEach((value, name) => fields.push([name, typeof value === 'string' ? value : value.name]))
  const { urls } = (await response.json()) as { urls: string[] }
  return { fields, urls }
}

/** The size in pixels of a stored image, read from the file itself. */
export const imageSize = (page: Page, url: string): Promise<{ width: number; height: number }> =>
  page.evaluate(async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  }, url)
