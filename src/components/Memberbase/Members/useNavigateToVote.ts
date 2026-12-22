import { generatePath, useNavigate } from 'react-router'
import { Routes } from '~routes'

export const useNavigateToVote = () => {
  const navigate = useNavigate()

  return (groupId: string) => {
    const votePath = generatePath(Routes.processes.create, { groupId })
    navigate(votePath)
  }
}
