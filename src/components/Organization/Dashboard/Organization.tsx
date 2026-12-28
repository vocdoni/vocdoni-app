import { Flex } from '@chakra-ui/react'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'
import QueryDataLayout from '~components/Layout/QueryDataLayout'
import EditOrganization from '~components/Organization/Edit'
import { MFARequirement } from '~components/Organization/MFARequirement'

const OrganizationEdit = () => {
  const { isLoading, isError, error, refetchAccount } = useSaasAccount()

  return (
    <QueryDataLayout loading={isLoading} isError={isError} error={error} onRetry={refetchAccount}>
      <Flex flexDirection='column' gap='6'>
        <EditOrganization />
        <MFARequirement />
      </Flex>
    </QueryDataLayout>
  )
}

export default OrganizationEdit
