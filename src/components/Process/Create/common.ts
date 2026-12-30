import { parse } from 'date-fns'
import type { AreaShares } from '~utils/images/geometry'
import { CensusTypes } from '../Census/CensusType'
import { TwoFAMethod } from './VoterAuthentication/utils'

/**
 * Reads the form's `yyyy-MM-dd` date (+ optional `HH:mm` time, midnight when missing) as local time.
 * Shared by the form validation and the process request so both measure the same instants.
 */
export const parseFormDateTime = (date: string, time?: string): Date =>
  parse(`${date} ${time || '00:00'}`, 'yyyy-MM-dd HH:mm', new Date())

// No max (empty, or the 0 a restored draft can carry) means "up to every option".
export const isValidMaxChoices = (max: number | null | undefined, min: number | null | undefined) =>
  !max || min == null || max >= min

export enum SelectorTypes {
  Single = 'singleChoice',
  Multiple = 'multiChoice',
}

/** An option's image as stored in `metadata.choices`. One saved before there were two sizes has only `default`. */
export type OptionImage = {
  default: string
  thumbnail?: string
  /** The part of `default` that `thumbnail` shows. Only when a person chose it. */
  area?: AreaShares
}

export interface Option {
  option: string
  description?: string
  image?: OptionImage
  /** Where the image's upload is followed (see OptionImages). Never sent. */
  imageSlot?: string
}

/**
 * Every question carries its own type, presentation and choice limits, so a
 * single process can mix single- and multiple-choice questions (each question
 * becomes its own on-chain election).
 */
export type Question = {
  title: string
  description: string
  options: Option[]
  type: SelectorTypes
  extendedInfo: boolean
  maxNumberOfChoices: number | null
  minNumberOfChoices: number | null
  /** Adds an explicit blank vote choice after the options. */
  blankChoice?: boolean
  /** The title the blank choice was created or stored with, so a later save does not rename it to the UI language. */
  blankChoiceTitle?: string
}

export type Census = {
  credentials: string[]
  use2FA: boolean
  use2FAMethod: TwoFAMethod
  // Voters prove their national ID with a digital certificate (credentials are then ['nationalId']).
  certAuth?: boolean
}

export type Process = {
  title: string
  description: string
  autoStart: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  questions: Question[]
  resultVisibility: 'live' | 'hidden'
  weightedVote: boolean
  anonymousVoting: boolean
  groupId: string
  census?: Census | null
  censusType: CensusTypes
  streamUri?: string
  draft?: boolean
  /** The questions start paused and the organizer opens them from the vote's page (`initialStatus: 'PAUSED'`). */
  startPaused: boolean
  /** Voters answer one question per screen (`metadata.voterLayout`); off shows them all on one screen. */
  oneByOne: boolean
  /** The restored draft stores a layout, either one: a save with QUESTION_BY_QUESTION off keeps it. */
  draftLayout?: boolean
  /** Voters see the results on the voting page, whether or not the questions start paused (`metadata.voterResults`). */
  showVoterResults: boolean
}

export const defaultQuestion: Question = {
  title: '',
  description: '',
  options: [{ option: '' }, { option: '' }],
  type: SelectorTypes.Single,
  extendedInfo: false,
  maxNumberOfChoices: null,
  minNumberOfChoices: null,
}

export const defaultProcessValues: Process = {
  title: '',
  description: '',
  autoStart: true,
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  questions: [defaultQuestion],
  resultVisibility: 'hidden',
  weightedVote: false,
  anonymousVoting: false,
  groupId: '',
  census: null,
  censusType: CensusTypes.CSP,
  streamUri: '',
  startPaused: false,
  oneByOne: false,
  showVoterResults: false,
}
