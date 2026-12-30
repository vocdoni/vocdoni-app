import type { VotingProcessResponse } from '@vocdoni/api-types'
import { textOf } from './format'

export type BallotTextField =
  | 'title'
  | 'description'
  | 'questionTitle'
  | 'questionDescription'
  | 'choiceTitle'
  | 'choiceDescription'

/** One text the voter was shown that reads differently now; `question` and `choice` are 0-based indexes. */
export type BallotTextChange = {
  key: string
  field: BallotTextField
  question?: number
  choice?: number
  before: string
  after: string
}

export type BallotImageField = 'header' | 'choiceImage' | 'choiceThumbnail'

/** One image the voter was shown that is another now: a new URL, or new bytes committed under the same URL. */
export type BallotImageChange = {
  key: string
  field: BallotImageField
  image: true
  question?: number
  choice?: number
  /** Image URLs; empty when there was, or is, no image. */
  before: string
  after: string
}

export type BallotChange = BallotTextChange | BallotImageChange

type Located = Omit<BallotTextChange, 'before' | 'after'> & { text: string }

const text = (value: unknown) => textOf(value as Parameters<typeof textOf>[0])

/** Every text the ballot shows, by a key that stays put while questions and choices keep their order. */
const ballotTexts = (election: VotingProcessResponse): Map<string, Located> => {
  const texts = new Map<string, Located>()
  const put = (entry: Located) => texts.set(entry.key, entry)
  put({ key: 't', field: 'title', text: text(election.title) })
  put({ key: 'd', field: 'description', text: text(election.description) })
  election.questions.forEach((question, q) => {
    put({ key: `q${q}.t`, field: 'questionTitle', question: q, text: text(question.title) })
    put({ key: `q${q}.d`, field: 'questionDescription', question: q, text: text(question.description) })
    question.choices.forEach((choice, c) => {
      put({ key: `q${q}.c${c}.t`, field: 'choiceTitle', question: q, choice: c, text: text(choice.title) })
      put({
        key: `q${q}.c${c}.d`,
        field: 'choiceDescription',
        question: q,
        choice: c,
        text: choice.meta?.description ?? '',
      })
    })
  })
  return texts
}

/**
 * The texts that changed between the ballot the voter saw and the current one, in ballot order. An edit of a published
 * vote keeps its questions and choices, so they are matched by position.
 */
export const ballotTextChanges = (seen: VotingProcessResponse, now: VotingProcessResponse): BallotTextChange[] => {
  const after = ballotTexts(now)
  const changes: BallotTextChange[] = []
  for (const { text: before, ...where } of ballotTexts(seen).values()) {
    const current = after.get(where.key)
    if (current && current.text !== before) changes.push({ ...where, before, after: current.text })
  }
  return changes
}

const imageUrl = (image: unknown, kind: 'default' | 'thumbnail') => {
  if (typeof image === 'string') return kind === 'default' ? image : ''
  const value = (image ?? {}) as Record<string, unknown>
  return typeof value[kind] === 'string' ? (value[kind] as string) : ''
}

type LocatedImage = Omit<BallotImageChange, 'before' | 'after' | 'image'> & { url: string }

/** Every image the ballot shows: the header and each choice's image and thumbnail. */
const ballotImages = (election: VotingProcessResponse): Map<string, LocatedImage> => {
  const images = new Map<string, LocatedImage>()
  images.set('h', { key: 'h', field: 'header', url: election.header ?? '' })
  election.questions.forEach((question, q) =>
    question.choices.forEach((choice, c) => {
      const image = (choice.meta as { image?: unknown } | undefined)?.image
      for (const [kind, field] of [
        ['default', 'choiceImage'],
        ['thumbnail', 'choiceThumbnail'],
      ] as const) {
        const key = `q${q}.c${c}.${kind}`
        images.set(key, { key, field, question: q, choice: c, url: imageUrl(image, kind) })
      }
    })
  )
  return images
}

/**
 * The images that changed between the ballot the voter saw and the current one. A same-URL image compares by the
 * content hash its metadata commits (`seenHashes` when the voter saw it, `hashes` now), so swapped bytes count too; one
 * without a known hash on either side compares by URL only.
 */
export const ballotImageChanges = (
  seen: VotingProcessResponse,
  now: VotingProcessResponse,
  seenHashes: Record<string, string>,
  hashes: Record<string, string>
): BallotImageChange[] => {
  const after = ballotImages(now)
  const changes: BallotImageChange[] = []
  for (const { url: before, ...where } of ballotImages(seen).values()) {
    const current = after.get(where.key)?.url ?? ''
    const [was, is] = [seenHashes[before], hashes[before]]
    if (before !== current || (before && was && is && was !== is))
      changes.push({ ...where, image: true, before, after: current })
  }
  return changes
}

/** When the vote was last edited after it was published, for the voter's "Changed on …" note. */
export const ballotEditedAt = (election: VotingProcessResponse): string | undefined =>
  // Cast until the published SDK types `contentUpdatedAt` (isdk#80); then read it off the response type.
  (election as VotingProcessResponse & { contentUpdatedAt?: string }).contentUpdatedAt || undefined

/**
 * The new text cut in three, the middle being what changed: the words between the first and the last that differ. Empty
 * when words were only taken out.
 */
export const changedWords = (before: string, after: string): [string, string, string] => {
  const was = before.split(/(\s+)/)
  const now = after.split(/(\s+)/)
  const shortest = Math.min(was.length, now.length)
  let start = 0
  while (start < shortest && was[start] === now[start]) start++
  let end = 0
  while (end < shortest - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end++
  return [now.slice(0, start), now.slice(start, now.length - end), now.slice(now.length - end)].map((part) =>
    part.join('')
  ) as [string, string, string]
}
