// Mirrors the backend's invalidEmail condition (saas-backend db/org_members_filter.go). The backend runs PCRE, so
// \s is ASCII whitespace and $ also accepts one final newline.
const EMAIL_PATTERN = /^[^@\t\n\v\f\r <>]+@[^@\t\n\v\f\r <>]+\.[^@\t\n\v\f\r <>]+\n?$/

// An empty email is missing, not incomplete.
export const isIncompleteEmail = (email: string) => !!email && !EMAIL_PATTERN.test(email)
