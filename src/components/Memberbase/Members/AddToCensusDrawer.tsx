import { Button, Text } from '@chakra-ui/react'
import { useQuery } from '@tanstack/react-query'
import { getElectionTitle } from '@vocdoni/react-components'
import { computeProcessStatus } from '@vocdoni/api-client'
import type { QuestionStatus } from '@vocdoni/api-types'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { useAuth } from '~components/Auth/useAuth'
import { censusGrowthPaymentErrorMessage, paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Select } from '~components/Form/Select'
import { PanelDrawer } from '~components/ui/Drawer'
import { useToast } from '~components/Toast'
import { useAddCensusParticipants } from '~src/queries/census'
import { paginatedElectionsQuery } from '~src/queries/organization'
import { useTable } from '../TableProvider'

type AddMembersToCensusDrawerProps = {
  isOpen: boolean
  onClose: () => void
}

const ACTIVE_PROCESS_STATUSES: QuestionStatus[] = ['ONGOING', 'UPCOMING', 'PAUSED']

export const AddMembersToCensusDrawer = ({ isOpen, onClose }: AddMembersToCensusDrawerProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { client } = useApiClient()
  const { currentAddress } = useAuth()
  const [selectedProcess, setSelectedProcess] = useState<{ id: string; title: string } | null>(null)
  const { selectedRows, resetSelectedRows } = useTable()
  const addCensusParticipants = useAddCensusParticipants()

  const electionsQuery = paginatedElectionsQuery(currentAddress, client, { limit: 100 })
  const { data: elections, isLoading: isLoadingElections } = useQuery({
    ...electionsQuery,
    enabled: electionsQuery.enabled && isOpen,
  })

  const processes = (elections?.processes ?? [])
    .filter((election) => ACTIVE_PROCESS_STATUSES.includes(computeProcessStatus(election.questions)))
    .map((election) => ({ id: election.id, title: getElectionTitle(election) || election.id }))

  const handleClose = () => {
    setSelectedProcess(null)
    onClose()
  }

  const handleAddToCensus = () => {
    if (!selectedProcess) return

    addCensusParticipants.mutate(
      { processId: selectedProcess.id, memberIds: selectedRows.map((row) => row.id) },
      {
        onSuccess: (response) => {
          toast({
            title: t('members.table.add_to_census_success', {
              defaultValue: '{{count}} member added to the census',
              defaultValue_other: '{{count}} members added to the census',
              count: response.added,
            }),
            description: response.errors?.length
              ? t('members.table.add_to_census_partial', {
                  defaultValue: 'Some members could not be added.',
                })
              : undefined,
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          resetSelectedRows()
          handleClose()
        },
        onError: (error: Error) => {
          const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
          toast({
            title: t('members.table.add_to_census_error', { defaultValue: 'Error adding members to the census' }),
            description: paymentMessage ?? error.message,
            type: 'error',
            duration: 3000,
            isClosable: true,
            action: buyRoomAction(error),
            ...(paymentMessage ? paymentErrorToastOptions : {}),
          })
        },
      }
    )
  }

  return (
    <PanelDrawer
      open={isOpen}
      placement='end'
      onOpenChange={({ open }) => (!open ? handleClose() : undefined)}
      size='sm'
      title={t('members.table.add_to_census', { defaultValue: 'Add to census' })}
      description={t('members.table.add_to_census_description', {
        defaultValue: 'Select an active voting process to add the members to its census.',
      })}
      bodyProps={{ display: 'flex', flexDirection: 'column', gap: '4' }}
    >
      <Select
        placeholder={t('members.table.select_process', { defaultValue: 'Select process' })}
        options={processes}
        isLoading={isLoadingElections}
        noOptionsMessage={() => t('members.table.no_active_processes', { defaultValue: 'No active processes found' })}
        getOptionLabel={(option) => option.title}
        getOptionValue={(option) => option.id}
        value={selectedProcess}
        onChange={(option) => setSelectedProcess(option)}
      />

      {selectedProcess && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.table.add_to_census_confirmation', {
            defaultValue: 'You will add {{count}} member to the "{{process}}" process census.',
            defaultValue_other: 'You will add {{count}} members to the "{{process}}" process census.',
            count: selectedRows.length,
            process: selectedProcess.title,
          })}
        </Text>
      )}

      <Button
        onClick={handleAddToCensus}
        mt='2'
        width='full'
        loading={addCensusParticipants.isPending}
        disabled={!selectedProcess || selectedRows.length === 0}
      >
        {t('members.table.add_to_census_button', {
          defaultValue: 'Add {{count}} member',
          count: selectedRows.length,
        })}
      </Button>
    </PanelDrawer>
  )
}
