import { useTranslation } from 'react-i18next'

/** What an organization's row says about its members; nothing while the total is unknown. */
export const useMembersNote = () => {
  const { t } = useTranslation()

  return (count: number | undefined) => {
    if (count === undefined) return undefined
    if (!count) return t('organization_menu.new', { defaultValue: 'New organization' })
    return t('organization_menu.members', {
      count,
      defaultValue_one: '{{count, number}} member',
      defaultValue_other: '{{count, number}} members',
    })
  }
}
