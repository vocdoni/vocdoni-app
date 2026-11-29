import { useTranslation } from 'react-i18next'
import { generatePath, useNavigate } from 'react-router'
import { Routes } from '~routes'
import type { Group } from '~src/queries/groups'

export const useGroupDisplay = (group: Group) => {
  const { t } = useTranslation()
  return {
    displayTitle: group.isAutoGroup ? t('groups_board.auto_group.title', { defaultValue: 'All Members' }) : group.title,
    displayDescription: group.isAutoGroup
      ? t('groups_board.auto_group.description', {
          defaultValue: 'Automatically includes all members of your organization.',
        })
      : group.description,
  }
}

export const useNavigateToVote = () => {
  const navigate = useNavigate()

  return (groupId: string) => {
    const votePath = generatePath(Routes.processes.create, { groupId })
    navigate(votePath)
  }
}
