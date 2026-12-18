import { Box, Checkbox, Fieldset, Flex } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { type MemberLabel, useAssignLabels, useLabels } from '~src/queries/labels'
import { type Member } from '~src/queries/members'
import { useLabelWriteErrorToast } from '../useLabelWriteErrorToast'
import { useLabelChangeToast } from './useLabelChangeToast'

type MemberLabelsProps = {
  member: Member
}

// The labels of one member in its edit form. Each tick saves at once, on its own: the form's unsaved edits are not
// part of it, and the form does not send labels.
export const MemberLabels = ({ member }: MemberLabelsProps) => {
  const { t } = useTranslation()
  const { data } = useLabels()
  const assign = useAssignLabels()
  const notifyChange = useLabelChangeToast()
  const showWriteError = useLabelWriteErrorToast()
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
        labelId: label.id,
        adding,
        changed,
        unchanged: result.matched - changed,
        memberIds,
        changedIds: memberIds,
      })
    } catch (error) {
      showWriteError(
        error,
        t('members.labels.bulk.assign_error', { defaultValue: 'Could not change the labels of the members' })
      )
    }
  }

  return (
    // The padding sits outside: a legend is drawn in the fieldset's border, above any padding.
    <Box px={{ base: '0', md: '4' }} py='3.5'>
      <Fieldset.Root size='sm'>
        <Fieldset.Legend>
          {t('members.labels.detail.heading', { defaultValue: 'Labels ({{count}})', count: carried.length })}
        </Fieldset.Legend>
        {data && labels.length === 0 ? (
          <Fieldset.HelperText>
            {t('members.labels.detail.empty', {
              defaultValue: 'You have no labels yet. Create one under Labels in the members list.',
            })}
          </Fieldset.HelperText>
        ) : (
          <Flex flexWrap='wrap' gap='2'>
            {labels.map((label) => (
              <Checkbox.Root
                key={label.id}
                layout='pill'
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
      </Fieldset.Root>
    </Box>
  )
}
