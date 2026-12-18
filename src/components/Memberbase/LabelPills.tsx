import { Checkbox, Flex } from '@chakra-ui/react'
import { type MemberLabel } from '~src/queries/labels'

type LabelPillsProps = {
  labels: MemberLabel[]
  /** The ids of the labels ticked. */
  selected: string[]
  onToggle: (labelId: string) => void
  disabled?: boolean
}

// The labels as ticked pills, shared by a member's form and the import's labels step.
export const LabelPills = ({ labels, selected, onToggle, disabled }: LabelPillsProps) => (
  <Flex flexWrap='wrap' gap='2'>
    {labels.map((label) => (
      <Checkbox.Root
        key={label.id}
        layout='pill'
        checked={selected.includes(label.id)}
        disabled={disabled}
        onCheckedChange={() => onToggle(label.id)}
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label>{label.name}</Checkbox.Label>
      </Checkbox.Root>
    ))}
  </Flex>
)
