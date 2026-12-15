import { Button, chakra, List, Separator, Text, useRecipe } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from '~theme/icons'

export const IMPORT_STEPS = ['upload', 'match', 'review', 'done'] as const
export type ImportStep = (typeof IMPORT_STEPS)[number]

type StepperProps = {
  current: ImportStep
  /** Going back to an earlier step; omitted once there's no going back (the import was sent) */
  onBack?: (step: ImportStep) => void
}

/** The wizard's four steps as a list. Only the steps already done are buttons, and they take you back. */
export const Stepper = ({ current, onBack }: StepperProps) => {
  const { t } = useTranslation()
  const recipe = useRecipe({ key: 'stepMark' })
  const labels: Record<ImportStep, string> = {
    upload: t('members.import.steps.upload', { defaultValue: 'Upload' }),
    match: t('members.import.steps.match', { defaultValue: 'Match' }),
    review: t('members.import.steps.review', { defaultValue: 'Review' }),
    done: t('members.import.steps.done', { defaultValue: 'Done' }),
  }
  const currentIndex = IMPORT_STEPS.indexOf(current)

  return (
    <List.Root
      as='ol'
      display='flex'
      alignItems='center'
      gap='3'
      flexWrap='wrap'
      aria-label={t('members.import.steps.label', { defaultValue: 'Import steps' })}
    >
      {IMPORT_STEPS.map((step, index) => {
        const done = index < currentIndex
        const active = index === currentIndex
        const mark = (
          <chakra.span aria-hidden css={recipe({ status: active ? 'active' : done ? 'done' : 'idle' })}>
            {done ? <CheckIcon /> : index + 1}
          </chakra.span>
        )
        const label = (
          <Text as='span' textStyle='caption' color={active ? 'fg' : 'fg.muted'}>
            {labels[step]}
          </Text>
        )

        return (
          <chakra.li key={step} display='flex' alignItems='center' gap='3' aria-current={active ? 'step' : undefined}>
            {index > 0 && <Separator display={{ base: 'none', sm: 'block' }} w='6' />}
            {done && onBack ? (
              <Button variant='link' onClick={() => onBack(step)}>
                {mark}
                {label}
              </Button>
            ) : (
              <chakra.span display='flex' alignItems='center' gap='2'>
                {mark}
                {label}
              </chakra.span>
            )}
          </chakra.li>
        )
      })}
    </List.Root>
  )
}
