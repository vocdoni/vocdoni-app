import { makeMembers } from './helpers/data'
import { expect, test } from './helpers/fixtures'
import {
  fillProcessWizard,
  identifyWithMemberNumber,
  importMembers,
  openVoter,
  publishProcess,
  signUpWithOrganization,
  submitBallot,
  voterScreen,
  walkQuestion,
} from './helpers/flows'
import { imageSize, loseNextUpload, optionImage, pickPhoto, uploadOf } from './helpers/images'
import { createSaasClient, saasApiUrl } from './helpers/stripe'

/**
 * The image of a vote's option, from the organiser's photo to the voter's tap, with a lost connection in between.
 *
 * The component tests cover every state of the option's card with a fake canvas and a fake storage. This spec covers
 * what they cannot: the files that a real browser makes, the api that stores and serves them, and a voter who chooses
 * by the picture. It runs on a phone too, where the action bar covers part of the ballot.
 */
test.describe("the images of a vote's options", () => {
  test('an organiser recovers an upload that failed, and a voter chooses an option by tapping its image', async ({
    page,
    browser,
  }) => {
    const seed = String(Date.now()).slice(-6)
    const [member] = makeMembers(1, seed)

    // --- organiser -------------------------------------------------------
    const organiser = await signUpWithOrganization(page, `Images Org ${seed}`)
    await importMembers(page, [member])
    await fillProcessWizard(page, {
      title: `E2E images ${seed}`,
      questions: [
        { title: 'What do we build?', extendedInfo: true, choices: [{ label: 'New park' }, { label: 'New library' }] },
      ],
      twoFactor: false,
    })
    const park = optionImage(page, 1)
    const library = optionImage(page, 2)

    // The first upload is lost. It is the second option's, so Publish cannot find it by looking at the first one only.
    await loseNextUpload(page)
    await pickPhoto(library, 'indigo')
    await expect(library.getByRole('alert')).toBeVisible()

    const parkUpload = await uploadOf(page, () => pickPhoto(park, 'seagreen'))
    await expect(park.getByRole('status')).toHaveText('Image uploaded')

    // Publish names the option that has no image, takes the organiser to its "Try again", and goes no further.
    await page.getByRole('button', { name: /^Publish$/ }).click()
    await expect(page.getByText('The image for “New library” was not uploaded.')).toBeVisible()
    const retry = library.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const libraryUpload = await uploadOf(page, () => retry.click())
    await expect(library.getByRole('status')).toHaveText('Image uploaded')

    // The request says whose the images are, and nothing about the file that was picked.
    const saas = createSaasClient(saasApiUrl())
    const [address] = await saas.getOrganizationAddresses(await saas.login(organiser.email, organiser.password))
    expect(libraryUpload.fields).toEqual([
      ['orgAddress', address],
      ['file', 'image.jpg'],
      ['file', 'image.jpg'],
    ])

    // Of a photo of 1800 x 2400, storage has the whole at 1600 px and its 4:3 cut at 800 px, in this order.
    for (const { urls } of [parkUpload, libraryUpload]) {
      expect(await Promise.all(urls.map((url) => imageSize(page, url)))).toEqual([
        { width: 1200, height: 1600 },
        { width: 800, height: 600 },
      ])
    }

    const processId = await publishProcess(page)

    // --- voter -----------------------------------------------------------
    const voter = await openVoter(browser, processId)
    try {
      await identifyWithMemberNumber(voter, member, 'question')
      const question = walkQuestion(voter, true)
      const image = (option: string) => question.getByRole('img', { name: option })
      const choice = (option: string) => question.getByRole('radio', { name: option })

      // Each option shows its own cut.
      await expect(image('New park')).toHaveAttribute('src', parkUpload.urls[1])
      await expect(image('New library')).toHaveAttribute('src', libraryUpload.urls[1])

      // The fields stay disabled until the SDK reports the voter able to vote, which can land after identification.
      await expect(choice('New library')).toBeEnabled({ timeout: 60_000 })
      await expect(choice('New library')).not.toBeChecked()
      await image('New library').click()
      await expect(choice('New library')).toBeChecked()

      await submitBallot(voter)
      await expect(voterScreen(voter, 'summary')).toBeVisible()
    } finally {
      await voter.context().close()
    }
  })
})
