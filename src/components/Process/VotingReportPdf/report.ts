import { explorerElectionUrl } from '@vocdoni/api-client'
import type {
  PublishedVotingProcessResponse,
  VotingProcessQuestion,
  VotingProcessQuestionResults,
  VotingProcessResultsResponse,
} from '@vocdoni/api-types'
import {
  BallotType,
  castVotingPower,
  isAbstainVisible,
  questionSelectionRange,
  tryInferQuestionBallotType,
} from '@vocdoni/ballot'
import {
  abstentionsOf,
  tallyBase,
  tallyOf,
  tallyPeople,
  tallyUnit,
  withServedCounts,
  type TallyUnit,
} from '~utils/question-tally'
import { getDefaultText } from './certificate-data'

/** A count, and the share (0 to 1) it is of something. The share is null when there is nothing to divide by. */
export type Share = { count: number; share: number | null }

export type ReportMethod = {
  type: BallotType
  /** Options a member can mark, order or give points to (a blank vote is not one of them). */
  options: number
  /** Multiple choice and approval: how many options a member can mark. */
  min?: number
  max?: number
  /** Ranked: points the first option of a ballot gets. Budget and quadratic: points or credits per member. */
  amount?: number
}

export type ReportRow = {
  /** `blank` is a cast blank vote; `unused`, the picks that multiple-choice voters left unmarked. */
  kind: 'option' | 'blank' | 'unused'
  name: string
  value: number
  /** Of the question's total, so the shares of a question add up to 100%. */
  share: number | null
  /**
   * A second share: of the members who voted on the question (multiple choice), or of the weight of the whole census
   * (weighted census), which is what a majority over the total weight is read against.
   */
  baseShare?: number
}

export type ReportQuestion = {
  number: number
  title: string
  /** `empty`: nobody voted on it. `canceled`: its votes were discarded. `unreadable`: its tally cannot be decoded. */
  status: 'counted' | 'empty' | 'canceled' | 'unreadable'
  method?: ReportMethod
  unit: TallyUnit
  /** The tally holds each member's points multiplied by their weight. */
  weightedPoints: boolean
  /** Members who voted on the question. */
  voted: number
  /** Members who identified, and those of them who did not vote on it. Absent when the count is not served. */
  identified?: number
  abstention?: Share
  /** Weighted census: the weight cast on the question, of the weight of the whole census. */
  weight?: Share
  rows: ReportRow[]
  total: number
  /** The public record of the question, where its figures can be checked. */
  explorerUrl?: string
}

/** The figures of the results report, without any wording: `report-text.ts` puts them into sentences. */
export type VotingReport = {
  id: string
  title: string
  organization: { name: string; address?: string }
  network?: string
  start?: Date
  /** When voting really stopped. */
  end?: Date
  /** The end it was set to, only if it stopped before. */
  scheduledEnd?: Date
  issuedAt: Date
  /** The size is absent when the API does not serve it: then nothing is said of it, rather than a census of 0. */
  census: { size?: number; weighted: boolean; totalWeight?: number; authFields: string[]; twoFaFields: string[] }
  /** Absent when no question has a ballot protocol to read it from (a legacy vote). */
  maxVoteOverwrites?: number
  /** Absent when some questions hid their results and others did not. */
  hiddenUntilEnd?: boolean
  turnout: {
    /** Members who voted. With two or more questions counted it is a floor: the count of the most voted one. */
    voted: Share
    votedIsFloor: boolean
    identified?: Share
    /** Those identified, and those of the whole census, who did not vote: ceilings when `votedIsFloor`. */
    abstentionIdentified?: Share
    abstentionCensus?: Share
    /** Weighted census: the least and the most weight cast on a question. */
    weight?: { min: Share; max: Share }
  }
  questions: ReportQuestion[]
}

const shareOf = (count: number, base: number): Share => ({ count, share: base > 0 ? count / base : null })

const parseDate = (value?: string | null): Date | undefined => {
  const date = value ? new Date(value) : undefined
  return date && !Number.isNaN(date.getTime()) ? date : undefined
}

const methodOf = (question: VotingProcessQuestion): ReportMethod | undefined => {
  const type = tryInferQuestionBallotType(question)
  if (!type) return undefined
  const options = question.choices.filter((choice) => !choice.blank).length
  const protocol = question.ballotProtocol
  switch (type) {
    case BallotType.MultiChoice:
    case BallotType.Approval:
      return { type, options, ...questionSelectionRange(question) }
    case BallotType.Ranked:
      return { type, options, amount: question.choices.length - 1 }
    case BallotType.Budget:
    case BallotType.Quadratic:
      // Points that follow each member's weight, or a protocol without a total, have no one figure to print.
      return { type, options, amount: protocol?.costFromWeight ? undefined : protocol?.maxTotalCost || undefined }
    default:
      return { type, options }
  }
}

/**
 * The options by result, ties in ballot order, then what is not an option: the blank vote and the unused picks. The
 * order is all the report says about who came first: declaring a winner is up to the organization.
 */
const rowsOf = (
  question: VotingProcessQuestion,
  results: VotingProcessQuestionResults,
  weighted: boolean,
  censusWeight?: number
): { rows: ReportRow[]; total: number } | null => {
  const tally = tallyOf(question, results)?.filter(
    // The bucket of unused picks is stuck at zero unless a pick can be left out.
    ({ value, votes }) => value !== undefined || isAbstainVisible(question, votes)
  )
  if (!tally) return null
  const total = tallyBase(tally)
  const base = tallyPeople(question, results, weighted) ?? censusWeight
  const rows = tally.map(({ value, votes }): ReportRow => {
    const choice = question.choices.find((entry) => entry.value === value)
    const kind = value === undefined ? 'unused' : choice?.blank ? 'blank' : 'option'
    return {
      kind,
      name: getDefaultText(choice?.title),
      value: votes,
      share: shareOf(votes, total).share,
      ...(base && kind !== 'unused' ? { baseShare: votes / base } : {}),
    }
  })
  const options = rows.filter(({ kind }) => kind === 'option').sort((a, b) => b.value - a.value)
  return { rows: [...options, ...rows.filter(({ kind }) => kind !== 'option')], total }
}

export const buildVotingReport = ({
  election,
  results,
  organizationName,
  issuedAt,
  closedEarly,
}: {
  election: PublishedVotingProcessResponse
  results: VotingProcessResultsResponse
  organizationName?: string
  issuedAt: Date
  closedEarly?: Date | null
}): VotingReport => {
  const { census } = election
  const weighted = census?.weighted === true
  const size = census?.size || undefined
  // Absent on an aggregation failure and on list reads: then the weight shares are left out, never guessed.
  const totalWeight = census?.totalWeight ?? undefined
  const served = new Map(results.questions?.map((entry) => [entry.questionId, entry]))

  const questions = election.questions.map((question, index): ReportQuestion => {
    const entry = served.get(question.id)
    // Abstentions a results read lacks come from the process read, as in the CSV, once its own are final.
    const carried = question.results?.finalResults ? question.results : undefined
    const abstentions = abstentionsOf(entry && withServedCounts(entry, carried))
    const voted = entry?.voteCount ?? 0
    const unit = tallyUnit(question, weighted)
    const identified = abstentions === undefined ? 0 : voted + abstentions
    const base = {
      number: index + 1,
      title: getDefaultText(question.title),
      method: methodOf(question),
      unit,
      // A budget that follows the member's weight already has it in its points.
      weightedPoints: weighted && unit === 'points' && !question.ballotProtocol?.costFromWeight,
      voted,
      ...(identified ? { identified, abstention: shareOf(abstentions ?? 0, identified) } : {}),
      explorerUrl: question.upstreamId ? explorerElectionUrl(election.chainId, question.upstreamId) : undefined,
    }
    if (question.status === 'CANCELED') return { ...base, status: 'canceled', rows: [], total: 0 }
    // Null on a budget or a quadratic question, whose tally does not tell the weight cast.
    const cast = weighted && entry ? castVotingPower(question, entry.results) : null
    const censusWeight = cast !== null && unit === 'weight' ? totalWeight : undefined
    const tally = entry && rowsOf(question, entry, weighted, censusWeight)
    if (!tally) return { ...base, status: 'unreadable', rows: [], total: 0 }
    return {
      ...base,
      ...tally,
      status: voted > 0 || tally.total > 0 ? 'counted' : 'empty',
      ...(cast !== null && totalWeight ? { weight: shareOf(cast, totalWeight) } : {}),
    }
  })

  // The votes of a canceled question were discarded, so it says nothing about who voted.
  const live = questions.filter(({ status }) => status !== 'canceled')
  const voted = Math.max(0, ...live.map((question) => question.voted))
  const servedIdentified = results.identifiedUsers ?? election.results?.identifiedUsers
  // Whoever voted had identified, so a login count read below the votes is taken as the votes.
  const identified = servedIdentified === undefined ? undefined : Math.max(servedIdentified, voted)
  const weights = live.flatMap(({ weight }) => (weight ? [weight.count] : []))
  const end = parseDate(election.endDate)
  const protocols = election.questions.flatMap(({ ballotProtocol }) => ballotProtocol ?? [])
  const hidden = election.questions.filter(({ secretUntilTheEnd }) => secretUntilTheEnd).length

  return {
    id: election.id,
    title: getDefaultText(election.title).trim() || election.id,
    organization: { name: organizationName || election.orgAddress, address: election.orgAddress || undefined },
    network: election.chainId || undefined,
    start: parseDate(election.startDate),
    end: closedEarly ?? end,
    scheduledEnd: closedEarly ? end : undefined,
    issuedAt,
    census: {
      size,
      weighted,
      totalWeight,
      authFields: census?.authFields ?? [],
      twoFaFields: census?.twoFaFields ?? [],
    },
    maxVoteOverwrites: protocols.length
      ? Math.max(...protocols.map(({ maxVoteOverwrites }) => maxVoteOverwrites ?? 0))
      : undefined,
    hiddenUntilEnd: hidden === 0 || hidden === election.questions.length ? hidden > 0 : undefined,
    turnout: {
      voted: shareOf(voted, size ?? 0),
      votedIsFloor: live.length > 1 && voted > 0,
      ...(identified === undefined ? {} : { identified: shareOf(identified, size ?? 0) }),
      ...(identified ? { abstentionIdentified: shareOf(identified - voted, identified) } : {}),
      ...(size ? { abstentionCensus: shareOf(Math.max(size - voted, 0), size) } : {}),
      ...(weights.length && totalWeight
        ? {
            weight: {
              min: shareOf(Math.min(...weights), totalWeight),
              max: shareOf(Math.max(...weights), totalWeight),
            },
          }
        : {}),
    },
    questions,
  }
}
