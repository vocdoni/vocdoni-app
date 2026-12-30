import { Box, Button, Flex, type FlexProps, Icon, Popover, Portal, Spinner, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ErrorIcon, HelpIcon, ShieldCheckIcon } from '~theme/icons'
import { useMetadataVerificationContext, type MetadataVerificationContextValue } from './context'
import type { ContentField, FieldCheck, HashCheck, ProcessVerification } from './verify'

const STATUS_STYLE: Record<HashCheck, { icon: typeof ShieldCheckIcon; color: FlexProps['color'] }> = {
  verified: { icon: ShieldCheckIcon, color: 'status.success.fg' },
  mismatch: { icon: ErrorIcon, color: 'status.error.fg' },
  unverifiable: { icon: HelpIcon, color: 'fg.muted' },
  'no-hash': { icon: HelpIcon, color: 'fg.muted' },
}

const useStatusTexts = (source: MetadataVerificationContextValue['source']) => {
  const { t } = useTranslation()
  const unchecked = t('process.verification.status.unverifiable', { defaultValue: 'Content not checked' })

  const headline: Record<HashCheck, string> = {
    verified: t('process.verification.status.verified', { defaultValue: 'Content verified' }),
    mismatch: t('process.verification.status.mismatch', { defaultValue: 'Content does not match' }),
    unverifiable: unchecked,
    'no-hash': unchecked,
  }

  const description: Record<HashCheck, string> = {
    verified: t('process.verification.description.verified', {
      defaultValue: 'The texts and images of this vote are exactly the ones the organization published.',
    }),
    // `chain` is the organiser's own page, where "contact them" would be themselves.
    mismatch:
      source === 'chain'
        ? t('process.verification.description.mismatch_organizer', {
            defaultValue: 'Part of what is shown here is not what was published. Contact support.',
          })
        : t('process.verification.description.mismatch', {
            defaultValue:
              'Part of what is shown here is not what the organization published. Contact them before voting.',
          }),
    unverifiable: t('process.verification.description.unverifiable', {
      defaultValue:
        'We could not check that the texts and images of this vote are the ones the organization published. It may be the connection.',
    }),
    'no-hash': t('process.verification.description.no_hash', {
      defaultValue:
        'This vote was published without what we need to check its content, so we cannot confirm it is the original.',
    }),
  }

  return { headline, description }
}

const useFieldLabel = () => {
  const { t } = useTranslation()

  return ({ field, choice }: FieldCheck) => {
    const number = (choice ?? 0) + 1
    const labels: Record<ContentField, string> = {
      'process-title': t('process.verification.field.process_title', { defaultValue: 'Vote title' }),
      'process-description': t('process.verification.field.process_description', {
        defaultValue: 'Vote description',
      }),
      'question-title': t('process.verification.field.question_title', { defaultValue: 'Question' }),
      'question-description': t('process.verification.field.question_description', {
        defaultValue: 'Question description',
      }),
      choices: t('process.verification.field.choices', { defaultValue: 'Number of options' }),
      'choice-title': t('process.verification.field.choice_title', {
        number,
        defaultValue: 'Option {{number}} text',
      }),
      'choice-value': t('process.verification.field.choice_value', {
        number,
        defaultValue: 'Option {{number}} value',
      }),
      'choice-description': t('process.verification.field.choice_description', {
        number,
        defaultValue: 'Option {{number}} description',
      }),
      'choice-image': t('process.verification.field.choice_image', {
        number,
        defaultValue: 'Option {{number}} image',
      }),
      header: t('process.verification.field.header', { defaultValue: 'Header image' }),
      stream: t('process.verification.field.stream', { defaultValue: 'Video' }),
      'question-list': t('process.verification.field.question_list', { defaultValue: 'Question list' }),
    }
    return labels[field]
  }
}

type FailedPart = { key: string; label: string; details: string[] }

/** The parts that failed, when only some did: with every part alike, the message already says it all. */
const useFailedParts = (data?: ProcessVerification): FailedPart[] => {
  const { t } = useTranslation()
  const fieldLabel = useFieldLabel()
  if (!data || data.status === 'verified' || data.status === 'no-hash') return []

  const failed = (status: HashCheck) => status === data.status
  const parts = [
    {
      key: 'process',
      label: t('process.verification.process', { defaultValue: 'Vote details' }),
      document: data.process,
    },
    ...data.documents.map((document, index) => ({
      key: document.electionId ?? String(index),
      label: t('process.verification.question', { number: index + 1, defaultValue: 'Question {{number}}' }),
      document,
    })),
  ]
  const documents = parts.filter(({ document }) => failed(document.status))
  const images = data.media.some((medium) => failed(medium.status))
  if (data.status === 'unverifiable' && documents.length === parts.length) return []

  return [
    ...documents.map(({ key, label, document }) => ({
      key,
      label,
      details: (document.fields ?? []).filter((field) => failed(field.status)).map(fieldLabel),
    })),
    ...(images
      ? [{ key: 'images', label: t('process.verification.images', { defaultValue: 'Images' }), details: [] }]
      : []),
  ]
}

/**
 * Whether the ballot shown is the one that was published, as a small label that opens the explanation. It says so in
 * plain words, with no mention of how it is checked. Renders nothing for a process with no published question.
 */
export const MetadataVerificationIndicator = () => {
  const { t } = useTranslation()
  const verification = useMetadataVerificationContext()
  const { headline, description } = useStatusTexts(verification?.source ?? 'saas')
  const parts = useFailedParts(verification?.data)

  if (!verification?.enabled) return null
  const { data, pending, failed, checking, retry } = verification

  if (pending) {
    return (
      <Flex alignItems='center' gap='2' fontSize='sm' color='fg.muted'>
        <Spinner size='xs' />
        <Text>{t('process.verification.checking', { defaultValue: 'Checking content…' })}</Text>
      </Flex>
    )
  }

  const status: HashCheck = failed || !data ? 'unverifiable' : data.status
  const { icon, color } = STATUS_STYLE[status]

  return (
    <Popover.Root variant='note' positioning={{ placement: 'bottom-start' }}>
      <Popover.Trigger asChild>
        <Button variant='ghost' size='xs' alignSelf='start' px='1' ms='-1' color={color} data-status={status}>
          <Icon as={icon} />
          {headline[status]}
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content>
            <Popover.Body>
              <Flex alignItems='center' gap='2'>
                <Icon as={icon} color={color} />
                <Popover.Title textStyle='body-strong'>{headline[status]}</Popover.Title>
              </Flex>
              <Text textStyle='body-sm'>{description[status]}</Text>
              {parts.length > 0 && (
                <Box as='ul' display='flex' flexDirection='column' gap='1' textStyle='body-sm'>
                  {parts.map(({ key, label, details }) => (
                    <li key={key}>
                      <Text as='span' fontWeight='medium'>
                        {label}
                      </Text>
                      {details.length > 0 && (
                        <Text as='span' color='fg.muted'>
                          {`: ${details.join(', ')}`}
                        </Text>
                      )}
                    </li>
                  ))}
                </Box>
              )}
              {status === 'unverifiable' && (
                <Button size='xs' variant='outline' loading={checking} onClick={retry}>
                  {t('process.verification.retry', { defaultValue: 'Try again' })}
                </Button>
              )}
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  )
}
