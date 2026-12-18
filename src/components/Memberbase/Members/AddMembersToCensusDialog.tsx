import { Button, Checkbox, Dialog, Icon, Input, InputGroup, Stack, Table, Text } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { DialogHeader } from '~components/ui/DialogHeader'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { useGroup } from '~src/queries/groups'
import { useMembersSearch } from '~src/queries/members'
import { SearchIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { memberAlias } from './memberAlias'
import { MembersLoading } from './MembersShared'
import { useCensusParam } from './membersNavigation'
import { useCensusMemberWrites } from './useCensusMemberWrites'

const SEARCH_DEBOUNCE_MS = 250
const COLUMN_COUNT = 5

type AddMembersToCensusDialogProps = {
  onClose: () => void
}

// Adds members from all members to the open census; those already in it show checked and locked.
export const AddMembersToCensusDialog = ({ onClose }: AddMembersToCensusDialogProps) => {
  const { t } = useTranslation()
  const { censusId } = useCensusParam()
  const { data: census } = useGroup(censusId ?? '')
  const { resetSelectedRows } = useTable()
  const { isPending, addMembers } = useCensusMemberWrites()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)
  const { data, isLoading, error } = useMembersSearch(debouncedSearch, true)
  const members = data?.members ?? []
  const totalMatches = data?.pagination?.totalItems ?? 0
  const inCensus = new Set(census?.memberIds ?? [])
  const alreadyIn = t('members.censuses.add_dialog.already_in', { defaultValue: 'Already in this census' })
  const allIn =
    members.length > 0 &&
    !debouncedSearch &&
    totalMatches <= members.length &&
    members.every((member) => inCensus.has(member.id ?? ''))

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])

  const togglePicked = (id: string, checked: boolean) =>
    setPicked((current) => (checked ? [...current, id] : current.filter((pickedId) => pickedId !== id)))

  const submit = () => {
    if (!census || picked.length === 0 || isPending) return
    addMembers(census, picked, () => {
      resetSelectedRows()
      onClose()
    })
  }

  return (
    <Dialog.Root
      size='lg'
      open
      onOpenChange={({ open }) => !open && onClose()}
      initialFocusEl={() => searchRef.current}
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content>
          <Dialog.CloseTrigger asChild>
            <CloseButton />
          </Dialog.CloseTrigger>
          <DialogHeader
            title={
              census
                ? t('members.censuses.add_dialog.title', {
                    defaultValue: 'Add members to "{{name}}"',
                    name: census.title,
                  })
                : t('members.censuses.add_members', { defaultValue: 'Add members' })
            }
          />
          <Dialog.Body>
            <Stack gap='4'>
              <InputGroup
                startElement={<Icon as={SearchIcon} />}
                endElement={
                  search ? (
                    <CloseButton
                      size='xs'
                      aria-label={t('members.table.clear_search', { defaultValue: 'Clear search' })}
                      onClick={() => setSearch('')}
                    />
                  ) : undefined
                }
              >
                <Input
                  ref={searchRef}
                  aria-label={t('members.table.search_label', { defaultValue: 'Search members' })}
                  placeholder={t('members.table.search', { defaultValue: 'Name, email, number, ID or birth date' })}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </InputGroup>
              {/* A fixed height: the dialog keeps its size while the search changes the rows. */}
              <Table.ScrollArea h='80'>
                {/* ph-no-capture: the rows are member data, and the checkbox names carry the member names. */}
                <Table.Root variant='outline' rowStates className='ph-no-capture'>
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeader width='table.action' />
                      <Table.ColumnHeader>
                        {t('members.table.number_column', { defaultValue: 'No.' })}
                      </Table.ColumnHeader>
                      <Table.ColumnHeader>
                        {t('members.fields.firstname', { defaultValue: 'First name' })}
                      </Table.ColumnHeader>
                      <Table.ColumnHeader>
                        {t('members.fields.surname', { defaultValue: 'Last name' })}
                      </Table.ColumnHeader>
                      <Table.ColumnHeader>{t('members.fields.email', { defaultValue: 'Email' })}</Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {isLoading && (
                      <Table.Row>
                        <Table.Cell colSpan={COLUMN_COUNT}>
                          <MembersLoading />
                        </Table.Cell>
                      </Table.Row>
                    )}
                    {!!error && (
                      <Table.Row>
                        <Table.Cell colSpan={COLUMN_COUNT}>
                          <ListStateAlert
                            show
                            mb='0'
                            title={t('members.list.error', { defaultValue: 'Unable to load members' })}
                            error={error}
                          />
                        </Table.Cell>
                      </Table.Row>
                    )}
                    {allIn && (
                      <Table.Row>
                        <Table.Cell colSpan={COLUMN_COUNT}>
                          <Text textStyle='body-sm' color='fg.subtle'>
                            {t('members.censuses.add_dialog.all_in', {
                              defaultValue: 'All members are already in this census.',
                            })}
                          </Text>
                        </Table.Cell>
                      </Table.Row>
                    )}
                    {members.map((member) => {
                      const id = member.id ?? ''
                      const isInCensus = inCensus.has(id)
                      const isChecked = isInCensus || picked.includes(id)
                      const name = memberAlias(member)
                      return (
                        <Table.Row key={id} aria-selected={picked.includes(id) || undefined}>
                          <Table.Cell width='table.action'>
                            <Checkbox.Root
                              checked={isChecked}
                              disabled={isInCensus}
                              onCheckedChange={({ checked }) => togglePicked(id, checked === true)}
                            >
                              <Checkbox.HiddenInput aria-label={isInCensus ? `${name}, ${alreadyIn}` : name} />
                              <Checkbox.Control />
                            </Checkbox.Root>
                          </Table.Cell>
                          <Table.Cell>{member.memberNumber}</Table.Cell>
                          <Table.Cell>
                            {member.name}
                            {isInCensus && (
                              <Text textStyle='caption' color='fg.subtle'>
                                {alreadyIn}
                              </Text>
                            )}
                          </Table.Cell>
                          <Table.Cell>{member.surname}</Table.Cell>
                          <Table.Cell>
                            {member.email || (
                              <Text as='span' color='fg.subtle'>
                                {t('members.table.no_email', { defaultValue: 'No email' })}
                              </Text>
                            )}
                          </Table.Cell>
                        </Table.Row>
                      )
                    })}
                    {!isLoading && !error && debouncedSearch && members.length === 0 && (
                      <Table.Row>
                        <Table.Cell colSpan={COLUMN_COUNT}>
                          {/* ph-no-capture: the search can be a member's name or email, which session replays must not record. */}
                          <Text textStyle='body-sm' color='fg.subtle' className='ph-no-capture'>
                            {t('members.censuses.add_dialog.none', {
                              defaultValue: 'No member matches "{{search}}".',
                              search: debouncedSearch,
                            })}
                          </Text>
                        </Table.Cell>
                      </Table.Row>
                    )}
                    {totalMatches > members.length && (
                      <Table.Row>
                        <Table.Cell colSpan={COLUMN_COUNT}>
                          <Text textStyle='body-sm' color='fg.subtle'>
                            {t('members.censuses.add_dialog.more', {
                              defaultValue: 'Showing the first 100 of {{total, number}}. Search a name to find more.',
                              total: totalMatches,
                            })}
                          </Text>
                        </Table.Cell>
                      </Table.Row>
                    )}
                  </Table.Body>
                </Table.Root>
              </Table.ScrollArea>
            </Stack>
          </Dialog.Body>
          <Dialog.Footer>
            <Button variant='outline' onClick={onClose}>
              {t('actions.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button disabled={!census || picked.length === 0} loading={isPending} onClick={submit}>
              {picked.length === 0
                ? t('members.censuses.add_members', { defaultValue: 'Add members' })
                : t('members.censuses.add_dialog.submit', {
                    defaultValue: 'Add {{count}} member',
                    defaultValue_other: 'Add {{count}} members',
                    count: picked.length,
                  })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  )
}
