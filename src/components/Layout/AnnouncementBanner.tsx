import { AlertRoot as Alert, AlertDescription, chakra, HStack } from '@chakra-ui/react'
import { useLocalStorage } from '@uidotdev/usehooks'
import { type ComponentProps, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { Markdown } from '~components/ui/Markdown'
import { PageContainer } from '~components/ui/PageContainer'
import { useAppEnv } from '~src/app-env'

// Keep paragraphs marginless so the banner text stays vertically centred beside the close button.
const bannerMarkdownComponents: ComponentProps<typeof Markdown>['components'] = {
  p: ({ children }) => <chakra.p>{children}</chakra.p>,
}

type AnnouncementStatus = (typeof Statuses)[number]

export type AnnouncementBannerContents = {
  status: AnnouncementStatus
  message: string | Record<string, string>
  lsKey?: string
}

const Statuses = ['info', 'warning', 'success', 'error', 'neutral'] as const

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

const isAnnouncementBannerContents = (x: unknown): x is AnnouncementBannerContents => {
  if (!isRecord(x)) return false
  if (!Statuses.includes((x as AnnouncementBannerContents).status)) return false

  const msg = (x as AnnouncementBannerContents).message
  if (typeof msg !== 'string') {
    if (!isRecord(msg)) return false
    for (const [k, v] of Object.entries(msg)) {
      if (typeof k !== 'string' || typeof v !== 'string') return false
    }
  }
  if ('lsKey' in x && typeof (x as AnnouncementBannerContents).lsKey !== 'string') return false
  return true
}

const parseAnnouncement = (raw: string | undefined): AnnouncementBannerContents | null => {
  if (!raw || !raw.trim()) return null
  try {
    const obj = JSON.parse(raw)
    if (!isAnnouncementBannerContents(obj)) {
      console.warn('[Announcement] Invalid shape. Expected { status, message, lsKey? } with status in', Statuses)
      return null
    }
    return obj
  } catch (e) {
    console.warn('[Announcement] Invalid JSON in ANNOUNCEMENT:', e)
    return null
  }
}

/**
 * The banner is dismissed through localStorage, and `useLocalStorage` throws
 * outright when rendered on the server. The banner sits on the app root, which
 * is server-rendered whenever HOME_PROCESS_ID turns it into a process page, so
 * the storage-backed part is mounted only after hydration. Nothing is lost by
 * skipping the server pass: the dismissed flag only exists on the client, so a
 * server-rendered banner would flash for everyone who already closed it.
 */
const AnnouncementBanner = ({ limited = false }: { limited?: boolean }) => {
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => setHydrated(true), [])

  if (!hydrated) return null

  return <DismissibleAnnouncementBanner limited={limited} />
}

const DismissibleAnnouncementBanner = ({ limited }: { limited?: boolean }) => {
  const { i18n } = useTranslation()
  const rawAnnouncement = useAppEnv().ANNOUNCEMENT
  // Parse (and possibly warn) once per raw value instead of on every render.
  const announcement = useMemo(() => parseAnnouncement(rawAnnouncement), [rawAnnouncement])
  const [dismissed, setDismissed] = useLocalStorage(announcement?.lsKey || 'announcement.banner_dismissed', false)

  if (!announcement || dismissed) return null

  const message =
    typeof announcement.message === 'object'
      ? announcement.message[i18n.language] || announcement.message['en'] || null
      : announcement.message

  if (!message) return null

  const row = (
    <HStack w='full' justifyContent='space-between'>
      <AlertDescription>
        <Markdown components={bannerMarkdownComponents}>{message}</Markdown>
      </AlertDescription>
      <CloseButton onClick={() => setDismissed(true)} />
    </HStack>
  )

  // Limited: the strip stays edge to edge, its content keeps to the page column of the header and footer.
  return (
    <Alert status={announcement.status} layout='banner' px={limited ? '0' : undefined}>
      {limited ? <PageContainer asChild>{row}</PageContainer> : row}
    </Alert>
  )
}

export default AnnouncementBanner
