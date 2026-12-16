import { Button, Flex, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { type BulkSelection } from './useBulkSelection'

type BulkSelectionNoticeProps = {
  selection: BulkSelection
}

// Says why the selected members cannot be changed yet, or at all: their ids are still being read, could not be
// read, or are too many to read.
export const BulkSelectionNotice = ({ selection }: BulkSelectionNoticeProps) => {
  const { t } = useTranslation()

  if (selection.tooMany) {
    return (
      <Text textStyle='body-sm' color='fg.subtle'>
        {t('members.table.too_many', {
          defaultValue: 'Too many members to add to a census or delete at once. Narrow the list to fewer members.',
        })}
      </Text>
    )
  }
  if (selection.failed) {
    return (
      <Flex gap='2' align='center' flexWrap='wrap'>
        <Text textStyle='body-sm' color='fg.subtle'>
          {t('members.table.resolve_error', { defaultValue: 'Could not read the selected members.' })}
        </Text>
        <Button size='xs' variant='link' onClick={selection.retry}>
          {t('members.table.resolve_retry', { defaultValue: 'Try again' })}
        </Button>
      </Flex>
    )
  }
  if (selection.resolving) {
    return (
      <Text textStyle='body-sm' color='fg.subtle'>
        {t('members.table.resolving', { defaultValue: 'Getting the members ready…' })}
      </Text>
    )
  }
  return null
}
