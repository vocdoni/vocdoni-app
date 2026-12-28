import { Button, Card, Flex } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAskStepUp } from '~components/Auth/StepUp'
import { DashboardContents } from '~components/Dashboard/Contents'
import { EmptyState } from '~components/ui/EmptyState'
import type { OrgMFABlock } from '~queries/account'
import { Routes } from '~routes'
import { ShieldCheckIcon } from '~theme/icons'

/** Replaces the dashboard of an organization that requires two-factor authentication until the member has it. */
export const OrgMFARequired = ({ kind }: { kind: OrgMFABlock }) => {
  const { t } = useTranslation()
  const askStepUp = useAskStepUp()
  const [pending, setPending] = useState(false)

  // The step-up refreshes the profile, which lifts the block.
  const verify = async () => {
    if (!askStepUp) return
    setPending(true)
    try {
      await askStepUp()
    } catch {
      // closed without verifying: the notice stays
    } finally {
      setPending(false)
    }
  }

  return (
    <DashboardContents>
      <Flex flexDirection='column'>
        <Card.Root variant='plain' minH='full' maxW='card.empty' mx='auto'>
          <Card.Body>
            <EmptyState
              icon={ShieldCheckIcon}
              title={t('mfa.org.blocked_title', { defaultValue: 'Two-factor authentication required' })}
              description={
                kind === 'enroll'
                  ? t('mfa.org.blocked_enroll', {
                      defaultValue:
                        'This organization requires two-factor authentication. Set up a second factor to continue.',
                    })
                  : t('mfa.org.blocked_stepup', {
                      defaultValue: 'This organization requires two-factor authentication. Verify it to continue.',
                    })
              }
            >
              {kind === 'enroll' ? (
                <Button mt='4' asChild>
                  <Link to={Routes.dashboard.profile}>
                    {t('mfa.org.enroll_action', { defaultValue: 'Set up two-factor authentication' })}
                  </Link>
                </Button>
              ) : (
                askStepUp && (
                  <Button mt='4' loading={pending} onClick={verify}>
                    {t('mfa.org.stepup_action', { defaultValue: 'Verify to continue' })}
                  </Button>
                )
              )}
            </EmptyState>
          </Card.Body>
        </Card.Root>
      </Flex>
    </DashboardContents>
  )
}
