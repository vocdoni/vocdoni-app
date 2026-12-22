import type { Group } from '~src/queries/groups'

export const CENSUS_NAME_MAX_LENGTH = 60

export const normalizeCensusName = (name: string): string => name.trim().replace(/\s+/g, ' ')

// Accents and case are ignored, so "Café" and "cafe" clash.
const comparableName = (name: string): string =>
  normalizeCensusName(name)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()

const isTaken = (name: string, groups: Group[], exceptId?: string): boolean =>
  groups.some((group) => group.id !== exceptId && comparableName(group.title) === comparableName(name))

export type CensusNameError = 'required' | 'too_long' | 'duplicate'

// `exceptId` is the census being renamed, so it does not clash with its own name.
export const censusNameError = (name: string, groups: Group[], exceptId?: string): CensusNameError | null => {
  const normalized = normalizeCensusName(name)
  if (!normalized) return 'required'
  if (Array.from(normalized).length > CENSUS_NAME_MAX_LENGTH) return 'too_long'
  if (isTaken(normalized, groups, exceptId)) return 'duplicate'
  return null
}

// "Title (2)", "Title (3)"… for the first free number. The title is cut so the result still fits the length limit.
export const nextDuplicateName = (title: string, groups: Group[]): string => {
  const base = normalizeCensusName(title)
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`
    const candidate = `${Array.from(base)
      .slice(0, CENSUS_NAME_MAX_LENGTH - suffix.length)
      .join('')
      .trimEnd()}${suffix}`
    if (!isTaken(candidate, groups)) return candidate
  }
}
