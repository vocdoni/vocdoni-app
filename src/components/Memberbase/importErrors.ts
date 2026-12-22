import type { TFunction } from 'i18next'

// Refused while another import of the organization is still running (40914): the caller says so, and retries later.
export const importInProgressMessage = (t: TFunction): string =>
  t('members.import.in_progress', {
    defaultValue: 'Another import is still running. Try again when it ends.',
  })
