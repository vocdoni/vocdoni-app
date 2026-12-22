import { VocdoniApiClient } from '@vocdoni/api-client'
import type { RegisteredUser } from './flows'
import { createSaasClient, saasApiUrl } from './stripe'

/**
 * Sets which members may answer each question of a published process: `eligible[i]` holds the member numbers allowed
 * on question `i`, and the backend reads an empty list as "everyone". The app has no screen for it, so this is the
 * suite's one write that skips the UI; it runs as the organiser.
 */
export const restrictQuestions = async (
  user: RegisteredUser,
  processId: string,
  eligible: string[][]
): Promise<void> => {
  const apiUrl = saasApiUrl()
  const saas = createSaasClient(apiUrl)
  const token = await saas.login(user.email, user.password)
  const [address] = await saas.getOrganizationAddresses(token)
  const client = new VocdoniApiClient({ apiUrl, authToken: token })

  const memberIdByNumber = new Map<string | undefined, string | undefined>()
  for (let page: number | null = 1; page; ) {
    const { members, pagination } = await client.organizations.listMembers(address, page)
    for (const member of members) memberIdByNumber.set(member.memberNumber, member.id)
    page = pagination.nextPage
  }
  const process = await client.elections.get(processId)

  for (const [index, memberNumbers] of eligible.entries()) {
    const memberIds = memberNumbers.map((memberNumber) => {
      const id = memberIdByNumber.get(memberNumber)
      if (!id) throw new Error(`No organization member with member number ${memberNumber}`)
      return id
    })
    const questionId = process.questions[index]?.id
    if (!questionId) throw new Error(`Process ${processId} has no question ${index + 1}`)

    // The SDK has no call for this route yet: vocdoni/vocdoni-integrator-sdk#73.
    const response = await fetch(`${apiUrl}/processes/${processId}/questions/${questionId}/census`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberIds }),
    })
    const body = (await response.json().catch(() => undefined)) as { eligible?: number } | undefined
    if (!response.ok || body?.eligible !== memberIds.length) {
      throw new Error(`Setting the census of question ${index + 1} failed: ${response.status} ${JSON.stringify(body)}`)
    }
  }
}
