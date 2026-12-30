import { useElection } from '@vocdoni/react-components'
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createBlobUrls, resolveMediaSrc, revokeBlobUrls, voteGate, type VoteGate } from './gate'
import { useMetadataVerification, type MetadataVerificationSource } from './useMetadataVerification'
import type { ProcessVerification } from './verify'

export type MetadataVerificationContextValue = {
  /** False when there is nothing to check; the indicator then renders nothing. */
  enabled: boolean
  /** Where the committed hashes were read from (see `MetadataVerificationSource`). */
  source: MetadataVerificationSource
  pending: boolean
  /** A check is running, the first one or a retry. */
  checking: boolean
  failed: boolean
  data?: ProcessVerification
  gate: VoteGate
  /** Runs the check again, for a ballot that could not be checked. */
  retry: () => void
  /** The `src` to render a displayed image from (see `resolveMediaSrc`). */
  srcFor: (url?: string) => string | undefined
}

export const MetadataVerificationContext = createContext<MetadataVerificationContextValue | null>(null)

/** Null outside a {@link MetadataVerificationProvider}: shared slots then render as before. */
export const useMetadataVerificationContext = () => useContext(MetadataVerificationContext)

/**
 * Runs the ballot verification once for the voter page and shares its result: the indicator,
 * the vote button gate and the images rendered from their verified bytes all read it here.
 */
export const MetadataVerificationProvider = ({
  children,
  source = 'saas',
}: PropsWithChildren<{ source?: MetadataVerificationSource }>) => {
  const { election } = useElection()
  const { enabled, data, isPending, isFetching, isError, refetch } = useMetadataVerification(source)
  const parent = election as { upstreamId?: string; metadataURL?: string; metadataHash?: string } | null
  const hasParent = !!(parent?.upstreamId || parent?.metadataURL || parent?.metadataHash)
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({})
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  // Object URLs live as long as the result they were made from.
  useEffect(() => {
    const urls = createBlobUrls(data?.media ?? [])
    setBlobUrls(urls)
    return () => revokeBlobUrls(urls)
  }, [data])

  const srcFor = useCallback(
    (url?: string) => resolveMediaSrc(url, { enabled, mounted, hasParent, data, blobUrls }),
    [enabled, mounted, hasParent, data, blobUrls]
  )

  const value = useMemo<MetadataVerificationContextValue>(
    () => ({
      // The server never runs the check, so the first browser render cannot show it either.
      enabled: enabled && mounted,
      source,
      pending: enabled && isPending,
      checking: enabled && isFetching,
      failed: isError,
      data,
      gate: voteGate({ enabled, pending: enabled && isPending, failed: isError, data }),
      retry: () => void refetch(),
      srcFor,
    }),
    [enabled, mounted, source, isPending, isFetching, isError, data, refetch, srcFor]
  )

  return <MetadataVerificationContext.Provider value={value}>{children}</MetadataVerificationContext.Provider>
}

/** The `src` to render an image from: its verified bytes on the voter page, the URL elsewhere. */
export const useVerifiedMediaSrc = (url?: string) => {
  const context = useMetadataVerificationContext()
  return context ? context.srcFor(url) : url
}
