// The API sends WebAuthn options and takes credentials as JSON with base64url binaries. Browsers with
// PublicKeyCredential.parse*OptionsFromJSON and toJSON() convert them natively; this covers the rest.

type Json = Record<string, any>

type NativeJSON = {
  parseCreationOptionsFromJSON?: (options: Json) => PublicKeyCredentialCreationOptions
  parseRequestOptionsFromJSON?: (options: Json) => PublicKeyCredentialRequestOptions
}

export const fromBase64url = (value: string): ArrayBuffer => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export const toBase64url = (data: ArrayBuffer | ArrayBufferView): string => {
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const native = (): NativeJSON =>
  typeof PublicKeyCredential === 'undefined' ? {} : (PublicKeyCredential as unknown as NativeJSON)

const withBinaryIds = (list?: Json[]) =>
  list?.map((credential) => ({ ...credential, id: fromBase64url(credential.id) }))

export const creationOptions = (json: Json): PublicKeyCredentialCreationOptions => {
  try {
    const parsed = native().parseCreationOptionsFromJSON?.(json)
    if (parsed) return parsed
  } catch {}
  return {
    ...json,
    challenge: fromBase64url(json.challenge),
    user: { ...json.user, id: fromBase64url(json.user.id) },
    excludeCredentials: withBinaryIds(json.excludeCredentials),
  } as PublicKeyCredentialCreationOptions
}

export const requestOptions = (json: Json): PublicKeyCredentialRequestOptions => {
  try {
    const parsed = native().parseRequestOptionsFromJSON?.(json)
    if (parsed) return parsed
  } catch {}
  return {
    ...json,
    challenge: fromBase64url(json.challenge),
    allowCredentials: withBinaryIds(json.allowCredentials),
  } as PublicKeyCredentialRequestOptions
}

type AnyResponse = AuthenticatorResponse &
  Partial<Pick<AuthenticatorAttestationResponse, 'attestationObject' | 'getTransports'>> &
  Partial<Pick<AuthenticatorAssertionResponse, 'authenticatorData' | 'signature' | 'userHandle'>>

export const credentialToJSON = (credential: PublicKeyCredential): Json => {
  const withToJSON = credential as PublicKeyCredential & { toJSON?: () => Json }
  if (typeof withToJSON.toJSON === 'function') return withToJSON.toJSON()
  const r = credential.response as AnyResponse
  const response: Json = { clientDataJSON: toBase64url(r.clientDataJSON) }
  if (r.attestationObject) {
    response.attestationObject = toBase64url(r.attestationObject)
    response.transports = r.getTransports?.() ?? []
  }
  if (r.authenticatorData) response.authenticatorData = toBase64url(r.authenticatorData)
  if (r.signature) response.signature = toBase64url(r.signature)
  if (r.userHandle) response.userHandle = toBase64url(r.userHandle)
  return {
    id: credential.id,
    rawId: toBase64url(credential.rawId),
    type: credential.type,
    response,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  }
}

export const passkeysSupported = () => typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function'

// The browser answers a dismissed or timed-out prompt with NotAllowedError: not worth an error message.
export const isPasskeyCancelled = (error: unknown) => {
  const name = (error as { name?: string } | null)?.name
  return name === 'NotAllowedError' || name === 'AbortError'
}

class PasskeyCancelledError extends Error {
  name = 'NotAllowedError'
}

export const getPasskeyAssertion = async (publicKey: Json) => {
  const credential = await navigator.credentials.get({ publicKey: requestOptions(publicKey) })
  if (!credential) throw new PasskeyCancelledError()
  return credentialToJSON(credential as PublicKeyCredential)
}

export const createPasskey = async (publicKey: Json) => {
  const credential = await navigator.credentials.create({ publicKey: creationOptions(publicKey) })
  if (!credential) throw new PasskeyCancelledError()
  return credentialToJSON(credential as PublicKeyCredential)
}
