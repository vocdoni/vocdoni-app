import { Alert, Badge, Button, Grid, Image, Stack, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useMetadataVerificationContext } from '~components/Process/MetadataVerification/context'
import { useBallotChange } from '../ballot-change-context'
import type { BallotChange } from '../ballot-changes'

/** Where a corrected text sits, as the voter reads it: "Question 2, an option". */
const useWhere = () => {
  const { t } = useTranslation()
  return ({ field, question }: BallotChange) => {
    const number = (question ?? 0) + 1
    switch (field) {
      case 'title':
        return t('voter.ballot_changed.where.title', { defaultValue: 'Vote title' })
      case 'description':
        return t('voter.ballot_changed.where.description', { defaultValue: 'Vote description' })
      case 'questionTitle':
        return t('voter.ballot_changed.where.question', { defaultValue: 'Question {{number}}', number })
      case 'questionDescription':
        return t('voter.ballot_changed.where.question_description', {
          defaultValue: 'Question {{number}}, description',
          number,
        })
      case 'choiceTitle':
        return t('voter.ballot_changed.where.choice', { defaultValue: 'Question {{number}}, an option', number })
      case 'choiceDescription':
        return t('voter.ballot_changed.where.choice_description', {
          defaultValue: "Question {{number}}, an option's description",
          number,
        })
      case 'header':
        return t('voter.ballot_changed.where.header', { defaultValue: 'Vote header image' })
      case 'choiceImage':
        return t('voter.ballot_changed.where.choice_image', {
          defaultValue: "Question {{number}}, an option's image",
          number,
        })
      case 'choiceThumbnail':
        return t('voter.ballot_changed.where.choice_thumbnail', {
          defaultValue: "Question {{number}}, an option's thumbnail",
          number,
        })
    }
  }
}

/**
 * The organiser corrected the ballot while the voter is on it (board V4VoteEditVoter 3-4): each text or image before and now,
 * on top of the current step until "Got it". The answers stay; the vote cannot be cast until then.
 */
export const BallotChangeNotice = () => {
  const { t } = useTranslation()
  const where = useWhere()
  const change = useBallotChange()
  const srcFor = useMetadataVerificationContext()?.srcFor
  if (!change?.changes.length) return null
  const thumb = (src: string | undefined, label: string) =>
    src ? <Image src={src} alt={label} w='32' h='16' objectFit='contain' objectPosition='left' /> : <Text>—</Text>
  const count = change.changes.length
  return (
    <Alert.Root status='info' layout='ballot' mt='6' role='alert' data-testid='ballot-changed'>
      <Alert.Content>
        <Alert.Title>
          {t('voter.ballot_changed.title', {
            defaultValue_one: '{{count}} part of this vote was corrected',
            defaultValue_other: '{{count}} parts of this vote were corrected',
            count,
          })}
        </Alert.Title>
        <Stack as='ul' gap='3' mt='3'>
          {change.changes.map((entry) => (
            <Stack as='li' key={entry.key} gap='1'>
              <Text fontWeight='semibold'>{where(entry)}</Text>
              <Grid templateColumns='auto minmax(0, 1fr)' columnGap='3' rowGap='1'>
                <Text color='fg.muted'>{t('voter.ballot_changed.before', { defaultValue: 'Before' })}</Text>
                {'image' in entry ? (
                  thumb(
                    entry.before && change.seenSrc(entry.before),
                    t('voter.ballot_changed.before', { defaultValue: 'Before' })
                  )
                ) : (
                  <Text as='del' wordBreak='break-word'>
                    {entry.before || '—'}
                  </Text>
                )}
                <Text color='fg.muted'>{t('voter.ballot_changed.after', { defaultValue: 'Now' })}</Text>
                {'image' in entry ? (
                  thumb(
                    entry.after ? (srcFor ? srcFor(entry.after) : entry.after) : undefined,
                    t('voter.ballot_changed.after', { defaultValue: 'Now' })
                  )
                ) : (
                  <Text wordBreak='break-word'>{entry.after || '—'}</Text>
                )}
              </Grid>
            </Stack>
          ))}
        </Stack>
        <Alert.Description mt='3'>
          {t('voter.ballot_changed.answers_kept', { defaultValue: 'Your answers are kept.' })}
        </Alert.Description>
        <Button size='ballot-sm' alignSelf='start' mt='3' onClick={change.acknowledge}>
          {t('voter.ballot_changed.ok', { defaultValue: 'Got it' })}
        </Button>
      </Alert.Content>
    </Alert.Root>
  )
}

/** "Changed" beside a question corrected since the voter opened the ballot. */
export const BallotEditedTag = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  if (!useBallotChange()?.edited.has(index)) return null
  return (
    <Badge variant='subtle' colorPalette='blue' data-testid='text-changed'>
      {t('voter.ballot_changed.edited', { defaultValue: 'Changed' })}
    </Badge>
  )
}

/** "Changed on …" under the vote's head; nothing for a vote never edited after it was published. */
export const BallotEditedNote = ({ at }: { at?: string }) => {
  const { t } = useTranslation()
  if (!at) return null
  return (
    <Text textStyle='ballot-hint' color='fg.muted' mt='2' data-testid='ballot-edited-note'>
      {t('voter.ballot_changed.note', {
        defaultValue: 'Changed on {{date, datetime}}',
        date: new Date(at),
        formatParams: { date: { dateStyle: 'long', timeStyle: 'short' } },
      })}
    </Text>
  )
}
