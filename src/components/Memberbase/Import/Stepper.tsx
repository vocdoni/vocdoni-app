import { chakra, List, Separator, Text, useRecipe } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from '~theme/icons'

export const IMPORT_STEPS = ['upload', 'match', 'review', 'done'] as const
export type ImportStep = (typeof IMPORT_STEPS)[number]

// The three visible steps: the columns and the review are both the second one
const POSITION: Record<ImportStep, number> = { upload: 0, match: 1, review: 1, done: 2 }

type StepperProps = {
  current: ImportStep
  /** The import was sent and its job is over, so the last step is done rather than active */
  finished?: boolean
}

/** The import's three steps, shown at the end of the title row. They are not buttons: going back is each step's own. */
export const Stepper = ({ current, finished }: StepperProps) => {
  const { t } = useTranslation()
  const recipe = useRecipe({ key: 'stepMark' })
  const labels = [
    t('members.import.steps.file', { defaultValue: 'File' }),
    t('members.import.steps.check', { defaultValue: 'Review' }),
    t('members.import.steps.import', { defaultValue: 'Import' }),
  ]
  const position = POSITION[current]

  return (
    <List.Root
      as='ol'
      display='flex'
      flexDirection='row'
      flexShrink='0'
      flexWrap={{ base: 'wrap', sm: 'nowrap' }}
      alignItems='center'
      gap='3'
      aria-label={t('members.import.steps.label', { defaultValue: 'Import steps' })}
    >
      {labels.map((label, index) => {
        const done = index < position || (index === position && finished)
        const active = index === position && !finished
        const mark = (
          <chakra.span aria-hidden css={recipe({ status: active ? 'active' : done ? 'done' : 'idle' })}>
            {done ? <CheckIcon /> : index + 1}
          </chakra.span>
        )

        return (
          <chakra.li key={label} display='flex' alignItems='center' gap='3' aria-current={active ? 'step' : undefined}>
            {index > 0 && <Separator display={{ base: 'none', sm: 'block' }} w='6' />}
            <chakra.span display='flex' alignItems='center' gap='2'>
              {mark}
              <Text as='span' textStyle='body-sm' color={active ? 'fg' : done ? 'fg.muted' : 'fg.subtle'}>
                {active ? (
                  <Text as='strong' textStyle='body-strong'>
                    {label}
                  </Text>
                ) : (
                  label
                )}
              </Text>
            </chakra.span>
          </chakra.li>
        )
      })}
    </List.Root>
  )
}
