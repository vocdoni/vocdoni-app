import { useSaasAccount } from '~components/Account/SaasAccountProvider'
import QueryDataLayout from '~components/Layout/QueryDataLayout'
import EditOrganization from '~components/Organization/Edit'

const OrganizationEdit = () => {
  const { isLoading, isError, error, refetchAccount } = useSaasAccount()

  return (
    <QueryDataLayout loading={isLoading} isError={isError} error={error} onRetry={refetchAccount}>
      <EditOrganization />
    </QueryDataLayout>
  )
}

export default OrganizationEdit
