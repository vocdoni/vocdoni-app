import type { ReactElement } from 'react'
import { Trans, useTranslation } from 'react-i18next'

type MembersNoteProps = {
  count: number
  /** Draws the number where the translation marks it; plain text by default. */
  figure?: ReactElement
}

/** What an organization's row says about its members. */
export const MembersNote = ({ count, figure = <span /> }: MembersNoteProps) => {
  const { t } = useTranslation()
  if (!count) return t('organization_menu.new', { defaultValue: 'New organization' })

  return (
    <Trans
      i18nKey='organization_menu.members'
      count={count}
      components={{ figure }}
      defaults='<figure>{{count, number}}</figure> members'
      tOptions={{ defaultValue_one: '<figure>{{count, number}}</figure> member' }}
    />
  )
}
