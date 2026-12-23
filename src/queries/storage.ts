import { useOrganization } from '@vocdoni/react-components'
import { useCallback } from 'react'
import { ApiEndpoints } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'

/** Stores images for the current organization and returns their URLs, in the order given. */
export const useStoreImages = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const orgAddress = organization?.address

  return useCallback(
    async (images: Blob[], signal?: AbortSignal): Promise<string[]> => {
      const body = new FormData()
      if (orgAddress) body.append('orgAddress', orgAddress)
      // One field name for all, or the API may answer in another order. The file name is always ours: the one a person
      // gave the file stays in the browser
      images.forEach((image) => body.append('file', image, image.type === 'image/png' ? 'image.png' : 'image.jpg'))

      const { urls } = await bearedFetch<{ urls: string[] }>(ApiEndpoints.Storage, { method: 'POST', body, signal })
      if (urls.length !== images.length) {
        throw new Error(`Sent ${images.length} images to store and got ${urls.length} URLs`)
      }
      return urls
    },
    [bearedFetch, orgAddress]
  )
}
