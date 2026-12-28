import {
  credentialToJSON,
  creationOptions,
  fromBase64url,
  isPasskeyCancelled,
  requestOptions,
  toBase64url,
} from './webauthn'

const bytes = (buffer: ArrayBuffer | BufferSource) => Array.from(new Uint8Array(buffer as ArrayBuffer))

describe('webauthn helpers', () => {
  it('round-trips base64url without padding', () => {
    for (const data of [[], [1], [1, 2], [1, 2, 3], [251, 255, 191, 62, 63]]) {
      const encoded = toBase64url(new Uint8Array(data))
      expect(encoded).not.toMatch(/[+/=]/)
      expect(bytes(fromBase64url(encoded))).toEqual(data)
    }
  })

  it('encodes a view of part of a buffer only', () => {
    const view = new Uint8Array([9, 1, 2, 9]).subarray(1, 3)
    expect(toBase64url(view)).toBe(toBase64url(new Uint8Array([1, 2])))
  })

  it('turns the request options ids into binaries', () => {
    const options = requestOptions({
      challenge: toBase64url(new Uint8Array([1, 2, 3])),
      rpId: 'vocdoni.io',
      allowCredentials: [{ type: 'public-key', id: toBase64url(new Uint8Array([7])) }],
    })
    expect(bytes(options.challenge)).toEqual([1, 2, 3])
    expect(bytes(options.allowCredentials![0].id)).toEqual([7])
    expect(options.rpId).toBe('vocdoni.io')
  })

  it('turns the creation options ids into binaries', () => {
    const options = creationOptions({
      challenge: toBase64url(new Uint8Array([4])),
      rp: { name: 'Vocdoni' },
      user: { id: toBase64url(new Uint8Array([5, 6])), name: 'a@b.c', displayName: 'A' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ type: 'public-key', id: toBase64url(new Uint8Array([8])) }],
    })
    expect(bytes(options.challenge)).toEqual([4])
    expect(bytes(options.user.id)).toEqual([5, 6])
    expect(bytes(options.excludeCredentials![0].id)).toEqual([8])
    expect(options.user.name).toBe('a@b.c')
  })

  it('serializes an assertion', () => {
    const buffer = (...data: number[]) => new Uint8Array(data).buffer
    const credential = {
      id: 'abc',
      rawId: buffer(1),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      getClientExtensionResults: () => ({}),
      response: {
        clientDataJSON: buffer(2),
        authenticatorData: buffer(3),
        signature: buffer(4),
        userHandle: buffer(5),
      },
    } as unknown as PublicKeyCredential
    expect(credentialToJSON(credential)).toEqual({
      id: 'abc',
      rawId: toBase64url(buffer(1)),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: toBase64url(buffer(2)),
        authenticatorData: toBase64url(buffer(3)),
        signature: toBase64url(buffer(4)),
        userHandle: toBase64url(buffer(5)),
      },
    })
  })

  it('serializes an attestation with its transports', () => {
    const credential = {
      id: 'new',
      rawId: new Uint8Array([1]).buffer,
      type: 'public-key',
      authenticatorAttachment: null,
      getClientExtensionResults: () => ({}),
      response: {
        clientDataJSON: new Uint8Array([2]).buffer,
        attestationObject: new Uint8Array([3]).buffer,
        getTransports: () => ['internal'],
      },
    } as unknown as PublicKeyCredential
    const json = credentialToJSON(credential)
    expect(json.response).toEqual({
      clientDataJSON: toBase64url(new Uint8Array([2])),
      attestationObject: toBase64url(new Uint8Array([3])),
      transports: ['internal'],
    })
    expect(json.authenticatorAttachment).toBeUndefined()
  })

  it('prefers the browser toJSON', () => {
    const credential = { toJSON: () => ({ id: 'native' }) } as unknown as PublicKeyCredential
    expect(credentialToJSON(credential)).toEqual({ id: 'native' })
  })

  it('tells a dismissed prompt from a failure', () => {
    expect(isPasskeyCancelled(new DOMException('no', 'NotAllowedError'))).toBe(true)
    expect(isPasskeyCancelled(new Error('boom'))).toBe(false)
  })
})
