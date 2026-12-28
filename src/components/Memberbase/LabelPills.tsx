import { Checkbox, Flex } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { type MemberLabel } from '~src/queries/labels'

type LabelPillsProps = {
  labels: MemberLabel[]
  /** The ids of the labels ticked. */
  selected: string[]
  onToggle: (labelId: string) => void
  disabled?: boolean
  /** Pills of other kinds, placed after the labels in the same wrap. */
  children?: ReactNode
}

// A member's labels as checkbox pills, ticked by id.
export const LabelPills = ({ labels, selected, onToggle, disabled, children }: LabelPillsProps) => (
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
    {children}
  </Flex>
)
