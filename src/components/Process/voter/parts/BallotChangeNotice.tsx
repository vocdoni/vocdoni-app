import { Badge, Box, Button, chakra, Image, Text, useSlotRecipe, type TextProps } from '@chakra-ui/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMetadataVerificationContext } from '~components/Process/MetadataVerification/context'
import { plainText } from '~utils/plain-text'
import { useBallotChange } from '../ballot-change-context'
import { ballotEditedAt, changedWords, type BallotChange } from '../ballot-changes'
import { useVoterFlow } from '../flow-context'
import { InlineAction, LocalText } from './ScreenParts'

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

/** A text before and now, without its markdown; what changed is in bold in the new one. */
const TextPair = ({ before, after }: { before: string; after: string }) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotChange' })()
  const [was, now] = [plainText(before), plainText(after)]
  // An edit of the markup alone would read the same twice.
  const texts = was === now ? [before, after] : [was, now]
  const [start, changed, end] = changedWords(texts[0], texts[1])
  return (
    <Box css={styles.pair}>
      <chakra.span css={styles.when}>{t('voter.ballot_changed.before', { defaultValue: 'Before' })}</chakra.span>
      <del>{texts[0] || t('voter.ballot_changed.empty', { defaultValue: '(empty)' })}</del>
      <chakra.span css={styles.when}>{t('voter.ballot_changed.after', { defaultValue: 'Now' })}</chakra.span>
      <ins>
        {texts[1] ? (
          <>
            {start}
            {changed && <b>{changed}</b>}
            {end}
          </>
        ) : (
          t('voter.ballot_changed.empty', { defaultValue: '(empty)' })
        )}
      </ins>
    </Box>
  )
}

/** An image before and now, each from the bytes that were verified. */
const ImagePair = ({ before, after }: { before?: string; after?: string }) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotChange' })()
  const empty = t('voter.ballot_changed.empty', { defaultValue: '(empty)' })
  const was = t('voter.ballot_changed.before', { defaultValue: 'Before' })
  const now = t('voter.ballot_changed.after', { defaultValue: 'Now' })
  return (
    <Box css={styles.images}>
      <chakra.span css={styles.when}>{was}</chakra.span>
      {before ? <Image src={before} alt={was} css={styles.image} /> : <span>{empty}</span>}
      <chakra.span css={styles.when}>{now}</chakra.span>
      {after ? <Image src={after} alt={now} css={styles.image} /> : <span>{empty}</span>}
    </Box>
  )
}

/** The corrected texts and images, each before and now, under their count. */
const ChangeList = ({ titleId }: { titleId: string }) => {
  const { t } = useTranslation()
  const where = useWhere()
  const styles = useSlotRecipe({ key: 'ballotChange' })()
  const change = useBallotChange()
  const srcFor = useMetadataVerificationContext()?.srcFor
  if (!change) return null
  const nowSrc = (url: string) => (srcFor ? srcFor(url) : url)
  return (
    <>
      <chakra.h2 id={titleId} css={styles.title}>
        {t('voter.ballot_changed.title', {
          defaultValue_one: '{{count}} part of this vote was corrected',
          defaultValue_other: '{{count}} parts of this vote were corrected',
          count: change.changes.length,
        })}
      </chakra.h2>
      <chakra.ul css={styles.list}>
        {change.changes.map((entry) => (
          <li key={entry.key}>
            <chakra.p css={styles.where}>{where(entry)}</chakra.p>
            {'image' in entry ? (
              <ImagePair
                before={entry.before && change.seenSrc(entry.before)}
                after={entry.after ? nowSrc(entry.after) : undefined}
              />
            ) : (
              <TextPair before={entry.before} after={entry.after} />
            )}
          </li>
        ))}
      </chakra.ul>
    </>
  )
}

/**
 * The organiser corrected the ballot while the voter is on it (board V4VoteEditVoter 3-4): each text or image before and now,
 * on top of the current step until "Got it". The answers stay; the vote cannot be cast until then.
 */
export const BallotChangeNotice = () => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotChange' })()
  const id = useId()
  const change = useBallotChange()
  if (!change?.changes.length || change.voted) return null
  return (
    <Box as='section' css={styles.root} role='alert' aria-labelledby={id} data-testid='ballot-changed'>
      <ChangeList titleId={id} />
      <Box css={styles.end}>
        <chakra.p>{t('voter.ballot_changed.answers_kept', { defaultValue: 'Your answers are kept.' })}</chakra.p>
        <Button variant='outline' size='ballot-sm' onClick={change.acknowledge}>
          {t('voter.ballot_changed.ok', { defaultValue: 'Got it' })}
        </Button>
      </Box>
    </Box>
  )
}

/**
 * For a voter with nothing left to cast (board V4VoteEditVoter 5-6): when the vote was edited and, if that came after
 * they voted, "Show changes", which opens the same list. `lost`: a vote the chain does not hold is not called valid.
 */
export const VotedChanges = ({ lost = false }: { lost?: boolean }) => {
  const { t } = useTranslation()
  const { election } = useVoterFlow()
  const change = useBallotChange()
  const [open, setOpen] = useState(false)
  const styles = useSlotRecipe({ key: 'ballotChange' })({ after: 'vote' })
  const id = useId()
  const at = ballotEditedAt(election)
  if (!change?.voted) return null
  const changed = change.changes.length > 0
  if (!at && !changed) return null
  return (
    <>
      <Box css={styles.note}>
        <BallotEditedNote at={at} />
        {changed && (
          <InlineAction
            onClick={() => setOpen((shown) => !shown)}
            ariaExpanded={open}
            ariaControls={open ? `${id}-list` : undefined}
            testId='ballot-changes-toggle'
          >
            {open
              ? t('voter.ballot_changed.hide', { defaultValue: 'Hide changes' })
              : t('voter.ballot_changed.show', { defaultValue: 'Show changes' })}
          </InlineAction>
        )}
      </Box>
      {changed && open && (
        <Box as='section' id={`${id}-list`} css={styles.root} aria-labelledby={id} data-testid='ballot-changes'>
          <ChangeList titleId={id} />
          {!lost && (
            <chakra.p>{t('voter.ballot_changed.vote_valid', { defaultValue: 'Your vote is still valid.' })}</chakra.p>
          )}
        </Box>
      )}
    </>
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

/** "Changed on …", in the vote's head and on its entry; nothing for a vote never edited after it was published. */
export const BallotEditedNote = ({ at, mt }: { at?: string; mt?: TextProps['mt'] }) => {
  const { t } = useTranslation()
  if (!at) return null
  const date = new Date(at)
  return (
    <Text textStyle='body-sm' color='fg.subtle' mt={mt} data-testid='ballot-edited-note'>
      <LocalText>
        {t('voter.ballot_changed.note', {
          defaultValue: 'Changed on {{date, datetime}}',
          date,
          formatParams: {
            date: {
              day: 'numeric',
              month: 'long',
              year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            },
          },
        })}
      </LocalText>
    </Text>
  )
}
