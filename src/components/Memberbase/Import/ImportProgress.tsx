import {
  AlertContent,
  AlertDescription,
  AlertIndicator,
  AlertRoot as Alert,
  Box,
  Button,
  Dialog,
  Flex,
  List,
  Portal,
  Progress,
  Stack,
  Text,
} from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '~components/Auth/api'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import type { useImportJob } from './useImportJob'

type ImportProgressProps = {
  jobId: string | null
  /** The job's state, read by the page: the banner and the members list's empty state share one poll */
  job: ReturnType<typeof useImportJob>
  /** Closing the banner forgets the job */
  onDismiss: () => void
}

/** The API answers 404 for a job it no longer has, so there is nothing left to follow. */
const JOB_NOT_FOUND = 404

/** The members list's line about an import still running, or one that ended while the admin was away. */
export const ImportProgress = ({ jobId, job, onDismiss }: ImportProgressProps) => {
  const { t, i18n } = useTranslation()
  const [showErrors, setShowErrors] = useState(false)
  const notFound = job.lost && job.error instanceof ApiError && job.error.response?.status === JOB_NOT_FOUND

  useEffect(() => {
    if (jobId && notFound) onDismiss()
  }, [jobId, notFound, onDismiss])

  if (!jobId) return null

  const close = (
    <CloseButton
      size='sm'
      onClick={onDismiss}
      aria-label={t('members.import.banner.dismiss', { defaultValue: 'Dismiss' })}
    />
  )
  const errorCount = job.errors.length
  const added = job.data?.result?.added ?? 0
  const updated = job.data?.result?.updated ?? 0

  return (
    <Box mb='4'>
      {job.lost && (
        <Alert status='info'>
          <AlertIndicator />
          <AlertContent>
            <AlertDescription>
              {t('members.import.done.unknown_heading', { defaultValue: 'We can’t tell how the import is going' })}
            </AlertDescription>
          </AlertContent>
          <Flex gap='2' align='center'>
            <Button size='xs' variant='outline' loading={job.isFetching} onClick={() => void job.refetch()}>
              {t('members.import.done.check_again', { defaultValue: 'Check again' })}
            </Button>
            {close}
          </Flex>
        </Alert>
      )}
      {job.pending && !job.lost && (
        <Alert status='info'>
          <AlertIndicator />
          <AlertContent>
            <AlertDescription>
              <Stack gap='2'>
                <Text>
                  {t('members.import.banner.running', {
                    defaultValue: 'Importing your members… You can leave this page: your list updates when it’s done.',
                  })}
                </Text>
                <Progress.Root variant='job' value={job.progress}>
                  <Progress.Track aria-label={t('members.import.banner.label', { defaultValue: 'Import progress' })}>
                    <Progress.Range />
                  </Progress.Track>
                </Progress.Root>
              </Stack>
            </AlertDescription>
          </AlertContent>
          {close}
        </Alert>
      )}
      {job.completed && !errorCount && (
        <Alert status='success'>
          <AlertIndicator />
          <AlertContent>
            <AlertDescription>
              {added > 0
                ? t('members.import.banner.done', {
                    count: added,
                    formattedCount: added.toLocaleString(i18n.resolvedLanguage),
                    defaultValue_one: 'Import finished: {{formattedCount}} member added.',
                    defaultValue_other: 'Import finished: {{formattedCount}} members added.',
                  })
                : updated > 0
                  ? t('members.import.banner.done_updated', {
                      count: updated,
                      formattedCount: updated.toLocaleString(i18n.resolvedLanguage),
                      defaultValue_one: 'Import finished: {{formattedCount}} member updated.',
                      defaultValue_other: 'Import finished: {{formattedCount}} members updated.',
                    })
                  : t('members.import.banner.done_none', { defaultValue: 'Import finished.' })}
            </AlertDescription>
          </AlertContent>
          {close}
        </Alert>
      )}
      {job.completed && errorCount > 0 && (
        <Alert status='warning'>
          <AlertIndicator />
          <AlertContent>
            <AlertDescription>
              {t('members.import.banner.done_with_errors', {
                count: errorCount,
                defaultValue_one: 'Import finished, but one row had a value we couldn’t use.',
                defaultValue_other: 'Import finished, but {{count}} rows had values we couldn’t use.',
              })}
            </AlertDescription>
          </AlertContent>
          <Flex gap='2' align='center'>
            <Button size='xs' variant='outline' onClick={() => setShowErrors(true)}>
              {t('members.import.banner.view_errors', {
                count: errorCount,
                defaultValue_one: 'See the problem',
                defaultValue_other: 'See the {{count}} problems',
              })}
            </Button>
            {close}
          </Flex>
        </Alert>
      )}
      {job.failed && (
        <Alert status='error'>
          <AlertIndicator />
          <AlertContent>
            <AlertDescription>
              {t('members.import.banner.failed', {
                defaultValue: 'The import didn’t finish. Try again, or talk to us if it keeps happening.',
              })}
            </AlertDescription>
          </AlertContent>
          {close}
        </Alert>
      )}

      <Dialog.Root size='lg' open={showErrors} onOpenChange={({ open }) => setShowErrors(open)}>
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <DialogHeader title={t('members.import.banner.errors_title', { defaultValue: 'Import problems' })} />
              <Dialog.Body>
                {/* ph-no-capture: import errors quote the values of the offending rows */}
                <List.Root className='ph-no-capture' variant='hanging' size='compact'>
                  {job.errors.map((error, index) => (
                    <List.Item key={index} whiteSpace='pre-wrap'>
                      {error}
                    </List.Item>
                  ))}
                </List.Root>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant='outline'>{t('close', { defaultValue: 'Close' })}</Button>
                </Dialog.ActionTrigger>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size='sm' />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </Box>
  )
}
