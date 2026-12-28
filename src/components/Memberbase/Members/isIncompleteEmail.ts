// MongoDB evaluates the backend's invalidEmail pattern with PCRE2 (no UCP), so `\s` is ASCII whitespace and `$`
// also accepts one final newline.
const EMAIL_PATTERN = /^[^@\t\n\v\f\r <>]+@[^@\t\n\v\f\r <>]+\.[^@\t\n\v\f\r <>]+\n?$/

// An empty email is missing, not incomplete.
export const isIncompleteEmail = (email: string) => !!email && !EMAIL_PATTERN.test(email)
