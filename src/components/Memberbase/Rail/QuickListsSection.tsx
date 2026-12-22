import { useTranslation } from 'react-i18next'
import { FacetHint, FacetItem, FacetSection } from '~components/ui/FacetList'
import { type MemberCondition, useMembersSummary } from '~src/queries/members'
import { conditionLabel } from '../Members/conditionLabels'
import { useCensusParam, useMemberFilters } from '../Members/membersNavigation'

// The conditions the rail offers, in the order it shows them.
const QUICK_LISTS: MemberCondition[] = ['noEmail', 'noPhone', 'noContact', 'invalidEmail', 'minor', 'under30']

// The member conditions as a multiple-choice filter of the members list. In a census each count is the census's
// own, and no count shows until the census summary has it.
export const QuickListsSection = () => {
  const { t } = useTranslation()
  const { censusId } = useCensusParam()
  const { conditions: selectedConditions, toggleCondition } = useMemberFilters()
  const { data: summary } = useMembersSummary({ groupId: censusId ?? undefined })

  return (
    <FacetSection title={t('members.quick_lists.title', { defaultValue: 'Quick lists' })}>
      <FacetHint>
        {t('members.quick_lists.hint', { defaultValue: "Built automatically from each member's data." })}
      </FacetHint>
      {QUICK_LISTS.map((condition) => (
        <FacetItem
          key={condition}
          mode='multiple'
          label={conditionLabel(t, condition)}
          count={summary?.conditions[condition]}
          selected={selectedConditions.includes(condition)}
          onSelect={() => toggleCondition(condition)}
        />
      ))}
      <FacetHint>
        {t('members.quick_lists.combine_hint', {
          defaultValue: 'If you tick more than one, the members that meet all of them are shown.',
        })}
      </FacetHint>
    </FacetSection>
  )
}
