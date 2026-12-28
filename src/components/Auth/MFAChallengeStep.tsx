import { Button, Flex } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { SectionHeader } from '~components/ui/SectionHeader'
import { apiErrorDetails, ErrorCode } from './api'
import { MFAChallenge, MFASession, verifyMFACode, verifyMFAPasskey } from './mfa'
import { MFACodeForm } from './MFACodeForm'

type MFAChallengeStepProps = {
  challenge: MFAChallenge
  onVerified: (session: MFASession) => void
  // The challenge expired or was used up: the first step has to run again.
  onRestart: () => void
  onBack: () => void
}

// The second step of a sign-in whose first factor (password or Google) answered with a challenge.
export const MFAChallengeStep = ({ challenge, onVerified, onRestart, onBack }: MFAChallengeStepProps) => {
  const { t } = useTranslation()
  const toast = useToast()

  const finish = async (verify: () => Promise<MFASession>) => {
    let session: MFASession
    try {
      session = await verify()
    } catch (error) {
      if (apiErrorDetails(error)?.code === ErrorCode.MFAChallengeInvalid) return onRestart()
      throw error
    }
    if (session.recoveryCodesLeft !== undefined) {
      toast({
        type: 'warning',
        closable: true,
        duration: null,
        title: t('mfa.signin.recovery_used', { defaultValue: 'You signed in with a recovery code' }),
        description: t('mfa.signin.recovery_left', {
          defaultValue: 'Recovery codes left: {{left}}. You can generate a new set from your account page.',
          left: session.recoveryCodesLeft,
        }),
      })
    }
    onVerified(session)
  }

  return (
    <Flex direction='column' gap='6'>
      <SectionHeader
        title={t('mfa.signin.title', { defaultValue: 'Two-step verification' })}
        description={t('mfa.signin.description', {
          defaultValue: 'Your account has a second factor. Confirm it is you to finish signing in.',
        })}
      />
      <MFACodeForm
        methods={challenge.methods}
        onCode={(method, code) => finish(() => verifyMFACode(challenge.mfaToken, method, code))}
        onPasskey={() => finish(() => verifyMFAPasskey(challenge.mfaToken))}
      />
      <Button variant='link' size='sm' alignSelf='center' onClick={onBack}>
        {t('mfa.signin.back', { defaultValue: 'Back to sign in' })}
      </Button>
    </Flex>
  )
}
