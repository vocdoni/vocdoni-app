import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MetadataVerificationIndicator } from '~components/Process/MetadataVerification/Indicator'
import { AgendaList } from '~components/ui/AgendaList'
import { useVoterFlow } from '../flow-context'
import { ballotEditedAt } from '../ballot-changes'
import { textOf } from '../format'
import { BallotEditedNote } from './BallotChangeNotice'
import { ScreenLead } from './ScreenParts'
import { VoterMedia } from './VoterMedia'

/**
 * What identify shows between the title and the form: the vote's welcome (the lead, the media and the agenda) above the
 * help line. The agenda lists every question not canceled, as the page cannot know the voter's before they identify.
 * "Check your vote" on an ended vote keeps the help line and the media only.
 */
export const IdentifyIntro = ({ help }: { help: ReactNode }) => {
  const { t } = useTranslation()
  const { election, state } = useVoterFlow()
  if (state.checkReceipt) {
    return (
      <>
        {help}
        <VoterMedia />
        <BallotEditedNote mt='3' at={ballotEditedAt(election)} />
      </>
    )
  }
  return (
    <>
      <ScreenLead>{t('voter.welcome.lead')}</ScreenLead>
      <VoterMedia />
      <BallotEditedNote mt='3' at={ballotEditedAt(election)} />
      <MetadataVerificationIndicator />
      <AgendaList
        mt='ballot.agenda'
        label={t('voter.agenda')}
        items={election.questions.flatMap((question, index) =>
          question.status === 'CANCELED'
            ? []
            : [
                {
                  id: question.id,
                  number: String(index + 1),
                  title: textOf(question.title as Parameters<typeof textOf>[0]),
                },
              ]
        )}
      />
      {help}
    </>
  )
}
