// Kept free of xlsx and i18n imports, so the UI can read the limit without loading the parser.

/** The most rows a sheet may have; past this the file is refused rather than cut short. */
export const MAX_SHEET_ROWS = 500_000
