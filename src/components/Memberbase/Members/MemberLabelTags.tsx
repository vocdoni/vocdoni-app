import { Flex, Tag, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { Tooltip } from '~components/ui/Tooltip'
import { type MemberLabel, useLabels } from '~src/queries/labels'
import { type Member } from '~src/queries/members'

// Up to two labels show in full. With more, only the rarest shows and the rest fold into "and N more".
const MAX_FULL_LABELS = 2

// The labels a member carries, rarest first so the most telling ones show. Labels not loaded yet are left out.
export const MemberLabelTags = ({ member }: { member: Member }) => {
  const { t } = useTranslation()
  const { data } = useLabels()
  const labels = (member.labels ?? [])
    .map((id) => data?.labels.find((label) => label.id === id))
    .filter((label): label is MemberLabel => !!label)
    .sort((a, b) => a.membersCount - b.membersCount)

  if (!labels.length) return null

  const shown = labels.length > MAX_FULL_LABELS ? labels.slice(0, 1) : labels
  const rest = labels.slice(shown.length)

  return (
    <Flex gap='1' align='center' minW='0'>
      {shown.map((label) => (
        // A long name is capped and gives way with an ellipsis; the "and N more" tag beside it keeps its width
        <Tag.Root key={label.id} minW='0' maxW='24' title={label.name}>
          <Tag.Label truncate minW='0'>
            {label.name}
          </Tag.Label>
        </Tag.Root>
      ))}
      {rest.length > 0 && (
        <Tooltip
          content={rest.map((label) => label.name).join(', ')}
          // Member data: the tooltip portals out of the cell, so it carries the replay exclusion itself.
          contentProps={{ className: 'ph-no-capture' }}
        >
          <Tag.Root variant='overflow' flexShrink='0' tabIndex={0}>
            <Tag.Label>
              {t('members.labels.more', { defaultValue: 'and {{count}} more', count: rest.length })}
            </Tag.Label>
            <VisuallyHidden>
              {' '}
              {t('members.labels.more_names', {
                defaultValue: 'Also {{names}}',
                names: rest.map((label) => label.name).join(', '),
              })}
            </VisuallyHidden>
          </Tag.Root>
        </Tooltip>
      )}
    </Flex>
  )
}
