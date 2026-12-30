import { Button, Icon, MenuContent, MenuItem, MenuPositioner, MenuRoot, MenuTrigger } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronUpIcon, LanguageIcon } from '~theme/icons'
import { navigateToPublicLanguage, usePublicLanguageRouting } from '~i18n/usePublicLanguageRouting'
import { useLanguagesEnv } from '~src/app-env'

export const navigateToLanguage = (
  language: string,
  i18n: ReturnType<typeof useTranslation>['i18n'],
  supportedLanguages: string[],
  publicLanguageLinks?: Record<string, string>,
  navigate: (url: string) => void = (url) => window.location.assign(url)
) => {
  void navigateToPublicLanguage({
    language,
    supportedLanguages,
    publicLanguageLinks,
    navigate,
    changeLanguage: i18n.changeLanguage.bind(i18n),
  })
}

const LanguagesList = ({
  closeOnSelect,
  publicLanguageLinks,
}: {
  closeOnSelect: boolean
  publicLanguageLinks?: Record<string, string>
}) => {
  const { navigateToLanguage, currentLanguage } = usePublicLanguageRouting({ publicLanguageLinks })

  const languages = useLanguagesEnv()
  // Sort by language code rather than label: the labels are native names, so a
  // non-Latin script like Greek ('Ελληνικά') would always collate to the end.
  // The code ('el') keeps it within the Latin alphabet ordering instead.
  const languageEntries = Object.entries(languages).sort(([a], [b]) => a.localeCompare(b))

  return (
    <>
      {languageEntries.map(([k, label]) => {
        // Case-insensitive so a region-variant active language (e.g. 'pt-BR')
        // still matches its 'pt-br' key.
        const isSelected = k.toLowerCase() === currentLanguage?.toLowerCase()

        return (
          <MenuItem
            key={k}
            value={k}
            onClick={() => void navigateToLanguage(k)}
            closeOnSelect={closeOnSelect}
            w='full'
            display='flex'
            justifyContent='start'
            fontWeight={isSelected ? 'bold' : undefined}
            bg={isSelected ? 'bg.emphasized' : undefined}
            borderRadius='none'
          >
            {label}
          </MenuItem>
        )
      })}
    </>
  )
}

export const LanguagesMenu = ({ publicLanguageLinks, ...props }: { publicLanguageLinks?: Record<string, string> }) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)

  const languages = useLanguagesEnv()
  const hasMultipleLanguages = Object.keys(languages).length > 1
  if (!hasMultipleLanguages) {
    return null
  }

  return (
    <MenuRoot positioning={{ placement: 'bottom-end' }} onOpenChange={({ open }) => setIsOpen(open)}>
      <MenuTrigger asChild>
        <Button
          aria-label={t('form.select_language', { defaultValue: 'Language' })}
          variant='subtle'
          colorPalette='gray'
          minW='[none]'
          gap='1'
          {...props}
        >
          <Icon as={LanguageIcon} />
          {isOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </Button>
      </MenuTrigger>
      <MenuPositioner>
        <MenuContent minW='16' mt='2' maxH='60' overflowY='auto'>
          <LanguagesList closeOnSelect={true} publicLanguageLinks={publicLanguageLinks} />
        </MenuContent>
      </MenuPositioner>
    </MenuRoot>
  )
}
