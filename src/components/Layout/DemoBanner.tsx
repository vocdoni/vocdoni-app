import { AlertRoot as Alert, AlertDescription, AlertIndicator, HStack, Link } from '@chakra-ui/react'
import { Trans, useTranslation } from 'react-i18next'
import { PageContainer } from '~components/ui/PageContainer'
import { useAppEnv } from '~src/app-env'
import { isDemoEnvironment } from '~utils/vocdoni-network'

const RealAppUrl = 'https://app.vocdoni.io'

type DemoBannerProps = {
  /** The voter-facing notice: voters neither pay nor keep data here, they only need to know the vote is a test. */
  short?: boolean
  /** Keeps the content to the page column of the public header and footer; the strip stays edge to edge. */
  limited?: boolean
}

/**
 * Marks every page of the TRY demo. It reads only the app env, which is the same on server and client, so
 * unlike AnnouncementBanner it renders on the server; it cannot be dismissed.
 */
const DemoBanner = ({ short = false, limited = false }: DemoBannerProps) => {
  const { t } = useTranslation()
  const { VOCDONI_ENVIRONMENT } = useAppEnv()

  if (!isDemoEnvironment(VOCDONI_ENVIRONMENT)) return null

  const row = (
    <HStack w='full' gap='2'>
      <AlertIndicator />
      <AlertDescription>
        {short ? (
          t('demo_banner.short', { defaultValue: 'Demo vote, for testing only.' })
        ) : (
          <Trans
            i18nKey='demo_banner.full'
            defaults='Demo environment for testing only: payments are not real and data may be deleted at any time. Real elections: <appLink>app.vocdoni.io</appLink>'
            components={{ appLink: <Link href={RealAppUrl} fontWeight='semibold' textDecoration='underline' /> }}
          />
        )}
      </AlertDescription>
    </HStack>
  )

  return (
    <Alert status='warning' layout='banner' px={limited ? '0' : undefined}>
      {limited ? <PageContainer asChild>{row}</PageContainer> : row}
    </Alert>
  )
}

export default DemoBanner
