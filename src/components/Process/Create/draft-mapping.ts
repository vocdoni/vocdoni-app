import { isSecretUntilTheEnd } from '@vocdoni/api-client'
import type {
  CreateVotingProcessRequest,
  LocalizedInput,
  VotingProcessQuestion,
  VotingProcessQuestionRequest,
  VotingProcessQuestionType,
  VotingProcessResponse,
} from '@vocdoni/api-types'
import { format } from 'date-fns'
import { isQuestionByQuestion } from '~src/types/voting-process'
import type { AreaShares } from '~utils/images/geometry'
import { showsOpenSetTogether, voterLayoutChoice } from '~utils/voter-layout'
import { voterResultsChoice } from '~utils/voter-results'
import { defaultProcessValues, OptionImage, Process, SelectorTypes } from './common'
import { TwoFAMethod } from './VoterAuthentication/utils'

/** Resolve a LocalizedInput (string | Record<string,string>) to a plain string. */
const localStr = (v?: LocalizedInput): string => (typeof v === 'string' ? v : (v?.default ?? ''))

/** Per-choice extended info the create flow stores under `question.metadata.choices`. */
type ChoiceMeta = { value: number; description?: string; image?: unknown }

const choiceMetas = (question: Pick<VotingProcessQuestion, 'metadata'>): ChoiceMeta[] => {
  const choices = question.metadata?.choices
  return Array.isArray(choices) ? (choices as ChoiceMeta[]) : []
}

const isUrl = (value: unknown): value is string => typeof value === 'string' && value !== ''

// Two shares rounded to 4 decimals can add up to a little over the whole side
const WHOLE_SIDE = 1.001

/** Reads the area chosen for an image. One that lies outside the image, or is not an area, is as good as none. */
const toArea = (raw: unknown): AreaShares | undefined => {
  const { x, y, width, height } = (raw ?? {}) as AreaShares
  if (![x, y, width, height].every(Number.isFinite)) return
  if (x < 0 || y < 0 || width <= 0 || height <= 0) return
  if (x + width > WHOLE_SIDE || y + height > WHOLE_SIDE) return
  return { x, y, width, height }
}

/** Reads a stored image in any of its shapes: a plain URL, or an object with one or both sizes. */
export const toOptionImage = (raw: unknown): OptionImage | undefined => {
  if (isUrl(raw)) return { default: raw }

  const { default: whole, thumbnail, area: rawArea } = (raw ?? {}) as Record<string, unknown>
  if (!isUrl(whole)) return isUrl(thumbnail) ? { default: thumbnail } : undefined
  if (!isUrl(thumbnail)) return { default: whole }
  const area = toArea(rawArea)
  return { default: whole, thumbnail, ...(area && { area }) }
}

// `VotingProcessQuestion.type` uses the API's canonical lowercase names
// (VOTING_PROCESS_QUESTION_TYPES), not the app's camelCase SelectorTypes.
const MULTICHOICE_QUESTION_TYPE = 'multichoice'

/** Inverse of `getTwoFaFields`: the wizard's 2FA method for a set of API fields. */
const twoFaMethodOf = (fields: readonly string[]): TwoFAMethod | undefined => {
  const email = fields.includes('email')
  const phone = fields.includes('phone')

  if (email && phone) return 'voter_choice'
  if (email) return 'email'
  if (phone) return 'sms'
  return undefined
}

/**
 * Rehydrates the create-wizard form from a stored process (a draft, or a
 * published process being cloned).
 *
 * Lossy by design: `censusType` is a wizard-only leftover with no v2
 * counterpart. The census `groupId` does round-trip (saas-backend#606) and is
 * absent, rather than a zero id, for an organization-wide census.
 */
export const votingProcessToForm = (process: VotingProcessResponse, disableAnonymous?: boolean): Process => {
  const questions = process.questions ?? []

  const startDate = process.startDate ? new Date(process.startDate) : undefined
  const endDate = process.endDate ? new Date(process.endDate) : undefined

  const authFields = process.census?.authFields ?? []
  const twoFaFields = process.census?.twoFaFields ?? []
  const twoFaMethod = twoFaMethodOf(twoFaFields)
  const layout = voterLayoutChoice(questions)

  return {
    ...defaultProcessValues,
    title: localStr(process.title),
    description: localStr(process.description),
    autoStart: !startDate,
    startDate: startDate ? format(startDate, 'yyyy-MM-dd') : '',
    startTime: startDate ? format(startDate, 'HH:mm') : '',
    endDate: endDate ? format(endDate, 'yyyy-MM-dd') : '',
    endTime: endDate ? format(endDate, 'HH:mm') : '',
    streamUri: process.streamUri ?? '',
    startPaused: isQuestionByQuestion(process),
    // A vote that predates the choice reads as its voters see it: together, unless it started paused.
    oneByOne: !showsOpenSetTogether(process),
    draftLayout: layout !== null,
    // Off unless the creator chose to show them; a vote that predates the choice starts off, as a new one does.
    showVoterResults: voterResultsChoice(questions) === 'shown',
    resultVisibility: isSecretUntilTheEnd(process) ? 'hidden' : 'live',
    weightedVote: process.census?.weighted ?? false,
    // Force off when the anonymous voting option is not offered.
    anonymousVoting: !disableAnonymous && (process.census?.anonymous ?? false),
    groupId: process.census?.groupId ?? defaultProcessValues.groupId,
    // Two-factor alone is a complete configuration (the auth dialog confirms it
    // without credentials), so either half restores it.
    census:
      authFields.length || twoFaMethod
        ? {
            credentials: [...authFields],
            use2FA: twoFaFields.length > 0,
            use2FAMethod: twoFaMethod ?? 'email',
            ...(process.census?.certAuth && { certAuth: true }),
          }
        : defaultProcessValues.census,
    // A process always has at least one question (the API rejects an empty list),
    // but keep the wizard's default question rather than rendering an empty form.
    questions: questions.length
      ? questions.map((question) => {
          const metas = choiceMetas(question)
          const isMultiChoice = question.type === MULTICHOICE_QUESTION_TYPE
          // The blank choice is restored as the toggle, not as one of the options.
          const allChoices = question.choices ?? []
          const optionChoices = allChoices.filter((choice) => !choice.blank)
          const blankChoice = allChoices.find((choice) => choice.blank)

          return {
            title: localStr(question.title),
            description: localStr(question.description),
            type: isMultiChoice ? SelectorTypes.Multiple : SelectorTypes.Single,
            // The presence of the metadata block is the signal, not its contents:
            // the wizard writes `metadata.choices` whenever the toggle is on, and
            // an entry whose description and image are still empty serializes to
            // just `{ value }`. Inferring the flag from the contents therefore
            // lost the toggle on any question the user enabled but hadn't filled
            // in yet. Cloned published processes only carry `metadata.choices`
            // when the wizard wrote them, so this stays correct there too.
            extendedInfo: metas.length > 0,
            minNumberOfChoices: isMultiChoice ? (question.typeSetup?.minChoices ?? 0) : null,
            maxNumberOfChoices: isMultiChoice
              ? // A dense protocol's maxCount also counts the blank group's fields, which are not options.
                (question.typeSetup?.maxChoices ??
                Math.min(question.ballotProtocol?.maxCount ?? optionChoices.length, optionChoices.length))
              : null,
            ...(blankChoice && { blankChoice: true, blankChoiceTitle: localStr(blankChoice.title) }),
            options: optionChoices.map((choice) => {
              const meta = metas.find((entry) => entry.value === choice.value)

              return {
                option: localStr(choice.title),
                description: meta?.description,
                image: toOptionImage(meta?.image),
              }
            }),
          }
        })
      : defaultProcessValues.questions,
  }
}

const questionToRequest = (question: VotingProcessQuestion): VotingProcessQuestionRequest => ({
  title: question.title,
  description: question.description,
  // A secret multiple choice reads back its blank as a group of copies: a clone sends the first alone, and the SDK
  // rebuilds the group for the question's current minChoices.
  choices: question.choices?.filter((choice, index, all) => !choice.blank || all.findIndex((c) => c.blank) === index),
  // A question needs either a named type or a raw ballot protocol; backend-derived
  // questions can come back with an empty type, so fall back to their protocol.
  // uniqueChoices must be false on multichoice (the API rejects it since ballot
  // 1.0.0) — sanitize it here so clones of processes created before the fix
  // don't re-send the broken flag.
  ...(question.type
    ? {
        type: question.type as VotingProcessQuestionType,
        typeSetup:
          question.type === 'multichoice' && question.typeSetup
            ? { ...question.typeSetup, uniqueChoices: false }
            : question.typeSetup,
      }
    : { ballotProtocol: question.ballotProtocol }),
  secretUntilTheEnd: question.secretUntilTheEnd,
  metadata: question.metadata,
})

/**
 * Builds the create body for a copy of an existing process (clone as draft).
 *
 * Dates are intentionally dropped: a clone is scheduled afresh, and copying the
 * source's schedule would produce a draft that is already in the past.
 */
export const votingProcessToCreateRequest = (
  process: VotingProcessResponse,
  orgAddress: string,
  disableAnonymous?: boolean
): CreateVotingProcessRequest => ({
  orgAddress,
  title: process.title,
  description: process.description,
  header: process.header,
  streamUri: process.streamUri,
  census: {
    weighted: process.census?.weighted,
    // Omit when the anonymous voting option is not offered.
    anonymous: disableAnonymous ? undefined : process.census?.anonymous,
    authFields: process.census?.authFields,
    twoFaFields: process.census?.twoFaFields,
    certAuth: process.census?.certAuth,
    // Absent for an organization-wide census, which is exactly what we want to
    // send back for one.
    groupId: process.census?.groupId,
  },
  questions: (process.questions ?? []).map(questionToRequest),
})
