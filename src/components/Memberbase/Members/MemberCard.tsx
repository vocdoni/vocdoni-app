import { Card, Checkbox, Flex, Text } from '@chakra-ui/react'
import { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Member } from '~src/queries/members'
import { useTable } from '../TableProvider'
import { IncompleteEmail } from './IncompleteEmail'
import { isIncompleteEmail } from './isIncompleteEmail'
import { memberAlias } from './memberAlias'
import { MemberLabelTags } from './MemberLabelTags'

type MemberCardProps = {
  member: Member
  actions?: ReactNode
  selectable?: boolean
  children?: ReactNode
}

const MemberCard = ({ member, actions, selectable = true, children }: MemberCardProps) => {
  const { t } = useTranslation()
  const { isSelected, toggleOne } = useTable()
  const alias = memberAlias(member)

  return (
    // ph-no-capture: the whole card is excluded from session replays — member
    // data reaches both the body and the checkbox's aria-label.
    <Card.Root variant='list-item' className='ph-no-capture'>
      <Card.Header>
        <Flex gap='3' alignItems='center' minW='0'>
          {selectable && member.id && (
            <Checkbox.Root
              checked={isSelected(member.id)}
              onCheckedChange={({ checked }) => toggleOne(member.id!, checked === true)}
              aria-label={t('members.table.select_member', { defaultValue: 'Select {{name}}', name: alias })}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
            </Checkbox.Root>
          )}
          <Text textStyle='body-strong' lineClamp={2}>
            {alias}
          </Text>
        </Flex>
        {actions}
      </Card.Header>
      <Card.Body>
        {member.memberNumber && <Text textStyle='figure'>{member.memberNumber}</Text>}
        {member.email ? (
          isIncompleteEmail(member.email) ? (
            <IncompleteEmail email={member.email} />
          ) : (
            <Text truncate>{member.email}</Text>
          )
        ) : (
          <Text color='fg.subtle'>
            {member.phone
              ? t('members.table.no_email', { defaultValue: 'No email' })
              : t('members.table.no_contact', { defaultValue: 'No email or mobile' })}
          </Text>
        )}
        <MemberLabelTags member={member} />
      </Card.Body>
      {children}
    </Card.Root>
  )
}

export default MemberCard
