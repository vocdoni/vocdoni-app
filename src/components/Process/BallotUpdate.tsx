import { Alert } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { electionQueryKeys, useElection } from '@vocdoni/react-components'
import { createContext, type PropsWithChildren, useCallback, useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { metadataVerificationQueryKey } from './MetadataVerification/useMetadataVerification'

type BallotUpdateContextValue = {
  /** The last vote was rejected because the ballot changed after the voter loaded it. */
  updated: boolean
  /** Records a stale-ballot rejection and reloads the election. */
  report: () => void
  /** Drops the report: a new cast starts or is refused, and its own outcome is what to show. */
  clear: () => void
}

const BallotUpdateContext = createContext<BallotUpdateContextValue | null>(null)

/** Null outside a {@link BallotUpdateProvider}: nothing then reports a stale ballot. */
export const useBallotUpdate = () => useContext(BallotUpdateContext)

/**
 * Tracks a vote rejected for a stale ballot on the voter page. A report reloads the election and
 * its content verification, and the notice stays up until the next cast starts or is refused.
 */
export const BallotUpdateProvider = ({ children }: PropsWithChildren) => {
  const { election } = useElection()
  const queryClient = useQueryClient()
  const [updated, setUpdated] = useState(false)
  const electionId = election?.id

  const report = useCallback(() => {
    setUpdated(true)
    if (!electionId) return
    queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(electionId) })
    queryClient.invalidateQueries({ queryKey: metadataVerificationQueryKey(electionId) })
  }, [electionId, queryClient])

  const clear = useCallback(() => setUpdated(false), [])

  const value = useMemo(() => ({ updated, report, clear }), [updated, report, clear])

  return <BallotUpdateContext.Provider value={value}>{children}</BallotUpdateContext.Provider>
}

/** Tells the voter the ballot changed under them and must be reviewed before casting again. */
export const BallotUpdatedNotice = () => {
  const { t } = useTranslation()

  return (
    <Alert.Root status='warning' layout='ballot' mt='6' role='alert'>
      <Alert.Content>
        <Alert.Title>{t('process.ballot_updated.title', { defaultValue: 'The ballot has been updated' })}</Alert.Title>
        <Alert.Description>
          {t('process.ballot_updated.description', {
            defaultValue:
              'The organizer changed the content of this vote after you opened it. Review the updated questions and vote again.',
          })}
        </Alert.Description>
      </Alert.Content>
    </Alert.Root>
  )
}
