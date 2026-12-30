import { Box } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import DemoBanner from '~components/Layout/DemoBanner'
import { StaticLegalNotice } from '~components/Layout/LegalNotice'
import { VoterShell, type VoterShellColumn } from '~components/ui/VoterShell'
import { useVoterFlow } from './flow-context'
import { textOf } from './format'
import { ballotEditedAt } from './ballot-changes'
import { useBallotChange } from './ballot-change-context'
import { BallotChangeNotice, BallotEditedNote } from './parts/BallotChangeNotice'
import { DroppedAnswersNotice } from './parts/DroppedAnswersNotice'
import { VoterLegalLinks } from './parts/VoterActionBar'
import { VoterBrandLogo } from './parts/VoterBrandLogo'
import { VoterTopActions } from './parts/VoterTopActions'
import { RoomRail, RoomStepProgress } from './parts/RoomRail'
import { VoteLiveLine, VoteStatusLine } from './parts/VoteStatusLine'
import { CodeScreen } from './screens/CodeScreen'
import { IdentifyScreen } from './screens/IdentifyScreen'
import { QuestionScreen } from './screens/QuestionScreen'
import { ResultsScreen } from './screens/ResultsScreen'
import { RoomAllScreen } from './screens/RoomAllScreen'
import { RoomSetScreen } from './screens/RoomSetScreen'
import { SendingScreen } from './screens/SendingScreen'
import { SummaryScreen } from './screens/SummaryScreen'
import {
  AlreadyVotedScreen,
  CanceledScreen,
  CheckingScreen,
  ClosedScreen,
  NotEligibleScreen,
  UnavailableScreen,
  UpcomingScreen,
} from './screens/StateScreens'
import { VerifyReceiptScreen } from './screens/VerifyReceiptScreen'
import { VotedScreen } from './screens/VotedScreen'
import type { VoterScreen, VoterScreenKind } from './voter-flow'

// The screens whose content fills the column from `lg`; the rest keep the text at the lead measure. Either way the
// column is the same, so its left edge does not move from screen to screen.
const FULL: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'question',
  'summary',
  'voted',
  'results',
  'roomSet',
  'roomAll',
])

/** The screens that keep the vote's head, the strip's progress and the agenda: the walk's and a together vote's. */
const AGENDA_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'question',
  'summary',
  'roomSet',
  'roomAll',
  'voted',
])

// The hidden results are a status screen (board M9): only the figures fill the column.
const columnOf = (screen: VoterScreen): VoterShellColumn =>
  FULL.has(screen.kind) && !(screen.kind === 'results' && screen.state === 'hidden') ? 'full' : 'lead'

const Screen = ({ screen }: { screen: VoterScreen }) => {
  switch (screen.kind) {
    case 'identify':
      return <IdentifyScreen notice={screen.notice} />
    case 'code':
      return <CodeScreen />
    case 'checking':
      return <CheckingScreen />
    case 'unavailable':
      return <UnavailableScreen refused={screen.refused} />
    // Keyed by its question: another question mounts anew, so its heading takes the focus and is announced. A
    // question that turns votable or read-only keeps its screen.
    case 'question':
      return <QuestionScreen key={screen.index} index={screen.index} votable={screen.votable} />
    case 'summary':
      return <SummaryScreen />
    case 'sending':
      return <SendingScreen />
    case 'voted':
      return <VotedScreen />
    case 'alreadyVoted':
      return <AlreadyVotedScreen />
    case 'verifyReceipt':
      return <VerifyReceiptScreen />
    case 'upcoming':
      return <UpcomingScreen />
    case 'closed':
      return <ClosedScreen />
    case 'canceled':
      return <CanceledScreen />
    case 'notEligible':
      return <NotEligibleScreen />
    case 'results':
      return <ResultsScreen state={screen.state} />
    case 'roomSet':
      return <RoomSetScreen key={screen.set.join(',')} set={screen.set} />
    // One key for the whole vote: a question opening, closing or being cast changes it in place.
    case 'roomAll':
      return <RoomAllScreen />
  }
}

// The screens that carry the legal notice: identification and the state screens. The ballot, the sending and the
// receipt stay clear of it.
const LEGAL_NOTICE_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'identify',
  'alreadyVoted',
  'upcoming',
  'closed',
  'canceled',
  'notEligible',
  'unavailable',
  'results',
])

/** Whether a screen shows the legal notice under its content. */
export const showsLegalNotice = (kind: VoterScreenKind): boolean => LEGAL_NOTICE_SCREENS.has(kind)

/**
 * The voter page: the shell stays mounted and only the main column changes. The strip, its progress and the agenda
 * show on the walk's screens and a together vote's. The logo (or the Vocdoni symbol) is not a link.
 */
export const VoterView = ({ publicLanguageLinks }: { publicLanguageLinks?: Record<string, string> }) => {
  const { t } = useTranslation()
  const { screen, election, brand, facts } = useVoterFlow()
  const room = facts.room && AGENDA_SCREENS.has(screen.kind) ? facts.room : null
  // Once nothing is left to cast, these screens say in the column when the vote was edited (`VotedChanges`).
  const noteInColumn = !!useBallotChange()?.voted && (screen.kind === 'voted' || screen.kind === 'summary')
  // A walk that started paused, and a together vote, read the live line; a walk that did not, its closing date.
  const status =
    room && (facts.byQuestion || facts.openSetTogether) ? (
      <VoteLiveLine state={room.voteState} />
    ) : (
      <VoteStatusLine context='head' />
    )
  const title = textOf(election.title as Parameters<typeof textOf>[0])

  return (
    <VoterShell
      banner={<DemoBanner short />}
      name={brand.name}
      logo={brand.logo ? <VoterBrandLogo src={brand.logo} name={brand.name} /> : undefined}
      actions={<VoterTopActions publicLanguageLinks={publicLanguageLinks} />}
      head={
        room
          ? { title, status, note: noteInColumn ? undefined : <BallotEditedNote at={ballotEditedAt(election)} /> }
          : undefined
      }
      progress={room ? <RoomStepProgress /> : undefined}
      rail={
        // The summary is a centred column: the head without the agenda.
        room && screen.kind !== 'summary' ? (
          // The agenda carries what the voter cast: kept out of session replays.
          <Box className='ph-no-capture'>
            <RoomRail />
          </Box>
        ) : undefined
      }
      railLabel={t('voter.agenda')}
      column={columnOf(screen)}
      credit={{ text: t('voter.credit.text'), brand: t('voter.credit.brand'), links: <VoterLegalLinks /> }}
    >
      <BallotChangeNotice />
      <DroppedAnswersNotice />
      <Screen screen={screen} />
      {showsLegalNotice(screen.kind) && <StaticLegalNotice orgName={brand.name} variant='voter' />}
    </VoterShell>
  )
}
