import { MEMBER_FIELD_IDS, type MemberFieldId } from '../fields'

/**
 * What a file column becomes: a member field, extra info kept in `other`, nothing, or the labels its values name. The
 * labels column is never matched by itself: the admin picks it, and only one column can be it.
 */
export type ColumnTarget = MemberFieldId | 'fullName' | 'extra' | 'labels' | 'skip'

/** How a column was matched: by our dictionary, or left for the admin */
export type MatchResult = {
  targets: ColumnTarget[]
  /** Columns matched to a member field */
  matched: number
  /** Columns matched by an exact header or the app's field label, not by one inside a longer header */
  exact: boolean[]
  /** Every header is one of the template's, as the template names them */
  isTemplate: boolean
}

/**
 * A header reduced to what matters: no accents, case or punctuation. "Núm. soci" and "num soci"
 * meet at "num soci"; "col·legiat" and "collegiat" at "collegiat".
 */
export const normaliseHeader = (header: string) =>
  header
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[·•]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const compact = (header: string) => normaliseHeader(header).replace(/ /g, '')

/**
 * What people call each field in their spreadsheets. EN, ES and CA are covered in depth; FR, IT, PT,
 * DE, EU and EL as far as we know them. The app's own field labels in every language are here too,
 * so a template downloaded in any language comes back matched.
 */
const HEADER_SYNONYMS: Record<MemberFieldId | 'fullName', string[]> = {
  name: [
    'name',
    'first name',
    'given name',
    'forename',
    'nom',
    'nombre',
    'nom de pila',
    'nombre de pila',
    'prenom',
    'nome',
    'nome proprio',
    'vorname',
    'izena',
    'όνομα',
  ],
  // One column for both, split in two later: "Nom i cognoms" is a name and its surnames
  fullName: [
    'nom i cognoms',
    'nombre y apellidos',
    'cognoms i nom',
    'apellidos y nombre',
    'nom complet',
    'nombre completo',
    'full name',
    'nome completo',
    'cognoms nom',
    'nom cognoms',
    'apellidos nombre',
    'nombre apellidos',
    'surname name',
    'name surname',
    'last name first name',
    'first name last name',
    'name and surname',
    'surname and name',
  ],
  surname: [
    'surname',
    'surnames',
    'last name',
    'family name',
    'cognom',
    'cognoms',
    'apellido',
    'apellidos',
    'primer apellido',
    'nom de famille',
    'cognome',
    'apelido',
    'apelidos',
    'sobrenome',
    'nachname',
    'abizena',
    'abizenak',
    'επώνυμο',
  ],
  email: [
    'email',
    'e-mail',
    'mail',
    'email address',
    'correu',
    'correu electronic',
    'correo',
    'correo electronico',
    'courriel',
    'adresse e-mail',
    'posta elettronica',
    'endereco de email',
    'posta elektronikoa',
    'emaila',
  ],
  phone: [
    'phone',
    'phone number',
    'mobile',
    'mobile phone',
    'mobile number',
    'cell phone',
    'mobil',
    'mòbil',
    'movil',
    'móvil',
    'telèfon',
    'telèfon mòbil',
    'teléfono',
    'teléfono móvil',
    'telefono',
    'celular',
    'téléphone',
    'portable',
    'cellulare',
    'telemóvel',
    'telefone',
    'telefon',
    'handy',
    'telefonoa',
    'mugikorra',
    'τηλέφωνο',
  ],
  memberNumber: [
    'member number',
    'member no',
    'member id',
    'membership',
    'membership number',
    'núm. soci',
    'número de soci',
    'núm. de membre',
    'número de membre',
    'nº de membre',
    'nº soci',
    'num soci',
    'soci',
    'id soci',
    'socio',
    'número de socio',
    'nº socio',
    'id socio',
    'nº colegiado',
    'colegiado',
    'número de colegiado',
    'col·legiat',
    'número de col·legiat',
    'nº col·legiat',
    'número de miembro',
    "numéro d'adhérent",
    'numero socio',
    'número de sócio',
    'número de membro',
    'mitgliedsnummer',
    'kide-zenbakia',
    'bazkide zenbakia',
    'αριθμός μέλους',
  ],
  nationalId: [
    'dni',
    'nie',
    'nif',
    'dni/nie',
    'dni nif',
    'document',
    'documento',
    "document d'identitat",
    'documento de identidad',
    'national id',
    'id number',
    'passport',
    'passaport',
    'pasaporte',
    "pièce d'identité",
    "carte d'identité",
    'id nazionale',
    'codice fiscale',
    'cartão de cidadão',
    'cpf/rg',
    'cpf',
    'ausweisnummer',
    'nan/aiz',
    'nan',
    'αριθμός ταυτότητας',
  ],
  birthDate: [
    'birth date',
    'birthdate',
    'date of birth',
    'dob',
    'birthday',
    'data de naixement',
    'naixement',
    'data naix',
    'd naix',
    'f naix',
    'fecha nac',
    'f nac',
    'f nacimiento',
    'data nasc',
    'date naiss',
    'fecha de nacimiento',
    'fecha nacimiento',
    'nacimiento',
    'date de naissance',
    'data di nascita',
    'data de nascimento',
    'geburtsdatum',
    'jaioteguna',
    'ημερομηνία γέννησης',
  ],
  weight: [
    'weight',
    'voting power',
    'voting power (weight)',
    'votes',
    'pes',
    'peso',
    'vots',
    'votos',
    'poder de votació (pes)',
    'poder de voto (peso)',
    'stimmgewicht',
    'poids du vote',
    'peso del voto',
    'boto-pisua (pisua)',
    'δύναμη ψήφου (βάρος)',
  ],
  password: [
    'password',
    'contrasenya',
    'contraseña',
    'mot de passe',
    'passwort',
    'senha',
    'pasahitza',
    'κωδικός πρόσβασης',
  ],
}

// Too generic to match inside a longer header: "Nom del pare" isn't the member's name
const EXACT_ONLY = new Set([
  'name',
  'nom',
  'nome',
  'mail',
  'soci',
  'socio',
  'membership',
  'document',
  'documento',
  'pes',
  'peso',
  'votes',
  'vots',
  'votos',
  'nan',
  'nie',
  'nif',
  'cpf',
])

const EXACT = new Map<string, MemberFieldId | 'fullName'>()
const CONTAINED: { phrase: string; field: MemberFieldId | 'fullName' }[] = []
for (const field of [...MEMBER_FIELD_IDS, 'fullName' as const]) {
  for (const synonym of HEADER_SYNONYMS[field]) {
    if (!EXACT.has(compact(synonym))) EXACT.set(compact(synonym), field)
    const phrase = normaliseHeader(synonym)
    if (!EXACT_ONLY.has(phrase)) CONTAINED.push({ phrase, field })
  }
}
// Longest first, so "correu electronic" wins over a shorter phrase inside it
CONTAINED.sort((a, b) => b.phrase.length - a.phrase.length)

const containedField = (header: string) => {
  const padded = ` ${normaliseHeader(header)} `
  return CONTAINED.find(({ phrase }) => padded.includes(` ${phrase} `))?.field
}

const fieldOf = (header: string) => EXACT.get(compact(header)) ?? containedField(header)

/** Whether a header is one we'd match to a member field: tells the header row from a title above it. */
export const isKnownHeader = (header: string) => EXACT.has(compact(header)) || Boolean(containedField(header))

/**
 * Matches each file column to a member field: by the app's field labels first (a French "Nom" is a
 * surname), then by an exact synonym, then by one inside a longer header. Each field takes one column,
 * and a full-name column takes the place of name and surname; the rest are left out.
 */
export const autoMatch = (headers: string[], labels: Partial<Record<MemberFieldId, string>> = {}): MatchResult => {
  const targets: ColumnTarget[] = headers.map(() => 'skip')
  const taken = new Set<MemberFieldId | 'fullName'>()
  const exact = headers.map(() => false)
  const assign = (index: number, field?: MemberFieldId | 'fullName', isExact = false) => {
    if (!field || taken.has(field) || targets[index] !== 'skip') return
    targets[index] = field
    exact[index] = isExact
    taken.add(field)
  }

  const byLabel = new Map(
    (Object.entries(labels) as [MemberFieldId, string][]).map(([field, label]) => [compact(label), field])
  )
  // A header that names the whole person takes the place of name and surname only when it is exact, or when no column
  // is a name or surname: "Nom complet del tutor" next to "Nom" and "Cognoms" is the tutor's, not the member's
  const namesColumn = (header: string) =>
    [EXACT.get(compact(header)), byLabel.get(compact(header)), containedField(header)].some(
      (field) => field === 'name' || field === 'surname'
    )
  const exactFullName = headers.findIndex((header) => EXACT.get(compact(header)) === 'fullName')
  const fullNameIndex =
    exactFullName >= 0
      ? exactFullName
      : headers.some(namesColumn)
        ? -1
        : headers.findIndex((header) => containedField(header) === 'fullName')
  if (fullNameIndex >= 0) {
    assign(fullNameIndex, 'fullName')
    taken.add('name')
    taken.add('surname')
  }

  headers.forEach((header, index) => assign(index, byLabel.get(compact(header)), true))
  // French files name the first name "Prénom" and the surname "Nom", which elsewhere is the first name
  const hasPrenom = headers.some((header) => compact(header) === 'prenom')
  headers.forEach((header, index) => {
    const key = compact(header)
    assign(index, hasPrenom && key === 'nom' ? 'surname' : EXACT.get(key), true)
  })
  // The full-name pass above has already decided that header
  headers.forEach((header, index) => {
    const field = containedField(header)
    if (field !== 'fullName') assign(index, field)
  })

  const matched = targets.filter((target) => target !== 'skip').length
  const isTemplate =
    headers.length > 0 &&
    headers.every((header, index) => {
      const target = targets[index]
      return target !== 'skip' && target !== 'extra' && byLabel.get(compact(header)) === target
    })

  return { targets, matched, exact, isTemplate }
}

const SENSITIVE_WORDS = [
  'iban',
  'compte',
  'cuenta',
  'bank',
  'banc',
  'banco',
  'salut',
  'salud',
  'health',
  'sante',
  'observacions',
  'observaciones',
  'observations',
  'notes',
  'notas',
  'religion',
  'religio',
  'afiliacio',
  'afiliacion',
  'sindicat',
  'sindicato',
  'discapacitat',
  'discapacidad',
  'diagnostic',
  'diagnostico',
  'alergia',
  'allergia',
]

/** Headers that suggest health, money, beliefs or free notes: kept only knowingly. */
export const isSensitiveHeader = (header: string) =>
  normaliseHeader(header)
    .split(' ')
    .some((word) => SENSITIVE_WORDS.some((sensitive) => word.startsWith(sensitive)))
