import { Box, Checkbox, Flex, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { type MemberLabel, useAssignLabels, useLabels } from '~src/queries/labels'
import { type Member } from '~src/queries/members'
import { useLabelChangeToast } from './useLabelChangeToast'

type MemberLabelsProps = {
  member: Member
}

// The labels of one member in its edit form. Each tick saves at once, on its own: the form's unsaved edits are not
// part of it, and the form does not send labels.
export const MemberLabels = ({ member }: MemberLabelsProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { data } = useLabels()
  const assign = useAssignLabels()
  const notifyChange = useLabelChangeToast()
  const labels = data?.labels ?? []
  const carried = member.labels ?? []

  const toggle = async (label: MemberLabel) => {
    if (!member.id) return
    const memberIds = [member.id]
    const adding = !carried.includes(label.id)
    try {
      const result = await assign.mutateAsync({ ...(adding ? { add: [label.id] } : { remove: [label.id] }), memberIds })
      const stat = result.labels.find((item) => item.id === label.id)
      const changed = (adding ? stat?.added : stat?.removed) ?? 0
      notifyChange({
        name: label.name,
        adding,
        changed,
        unchanged: result.matched - changed,
        undo: { ...(adding ? { remove: [label.id] } : { add: [label.id] }), memberIds },
      })
    } catch (error) {
      toast({
        title: t('members.labels.bulk.assign_error', { defaultValue: 'Could not change the labels of the members' }),
        description: error.message,
        type: 'error',
        duration: 3000,
        isClosable: true,
      })
    }
  }

  return (
    <Box px='4' pb='4'>
      <Text textStyle='body-strong'>
        {t('members.labels.detail.heading', { defaultValue: 'Labels ({{count}})', count: carried.length })}
      </Text>
      {data && labels.length === 0 ? (
        <Text textStyle='body-sm' color='fg.subtle'>
          {t('members.labels.detail.empty', {
            defaultValue: 'You have no labels yet. Create one under Labels in the members list.',
          })}
        </Text>
      ) : (
        <Flex flexWrap='wrap' gap='3' mt='2'>
          {labels.map((label) => (
            <Checkbox.Root
              key={label.id}
              checked={carried.includes(label.id)}
              disabled={assign.isPending}
              onCheckedChange={() => toggle(label)}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
              <Checkbox.Label>{label.name}</Checkbox.Label>
            </Checkbox.Root>
          ))}
        </Flex>
      )}
    </Box>
  )
}
