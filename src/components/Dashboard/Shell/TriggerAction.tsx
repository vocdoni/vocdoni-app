import { VisuallyHidden } from '@chakra-ui/react'
import type { ReactNode } from 'react'

/**
 * What a menu's button does, said before the name it shows. Not an `aria-label`, which would replace that name (WCAG
 * 2.5.3, label in name).
 */
export const TriggerAction = ({ children }: { children: ReactNode }) => <VisuallyHidden>{children}. </VisuallyHidden>
