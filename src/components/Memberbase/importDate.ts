/** The day and month an import was made, in words, as its title and its undo line print them */
export const formatImportDay = (createdAt: string, language: string | undefined): string =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(new Date(createdAt))
