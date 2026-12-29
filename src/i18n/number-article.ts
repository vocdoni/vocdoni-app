// Catalan and Italian write a share with its article, elided before a number that is said with a vowel first
// ("el 64%", "l'11%"; "il 64%", "l'80%"). Decimals follow their whole part ("l'1,5%").
const ELIDED: Record<string, { article: string; numbers: (whole: number) => boolean }> = {
  ca: { article: 'el', numbers: (whole) => whole === 1 || whole === 11 },
  it: { article: 'il', numbers: (whole) => [1, 8, 11].includes(whole) || (whole >= 80 && whole < 90) },
}

/** A number up to 100 after its article, for the languages above; any other gets the number alone. */
export const numberWithArticle = (value: number, language = ''): string => {
  const rule = ELIDED[language.split('-')[0]]
  const text = value.toLocaleString(language || undefined)
  if (!rule) return text
  return rule.numbers(Math.trunc(value)) ? `l'${text}` : `${rule.article} ${text}`
}
