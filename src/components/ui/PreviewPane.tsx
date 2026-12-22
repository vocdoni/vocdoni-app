import { chakra } from '@chakra-ui/react'
import { PreviewPane as previewPaneRecipe } from '~theme/recipes/previewPane'

/** The side of a dialog that previews what voters will see, on an inset surface set off from the controls beside it. */
export const PreviewPane = chakra('div', previewPaneRecipe)
