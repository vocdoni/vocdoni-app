import { describe, expect, it, vi } from 'vitest'
import { versionHandler } from './version.mjs'

const COMMIT = '0123456789abcdef0123456789abcdef01234567'

function run(env: Record<string, string>, { method = 'GET', path = '/version.json' } = {}) {
  const res = { setHeader: vi.fn(), json: vi.fn() }
  const next = vi.fn()
  versionHandler(env as never)({ method, path } as never, res as never, next)
  return { res, next }
}

describe('versionHandler', () => {
  it('reports the release, the commit and the run that built the image, uncached', () => {
    const { res, next } = run({ RELEASE_VERSION: 'v3.4.0', BUILD_COMMIT: COMMIT, BUILD_URL: 'https://ci.test/1' })

    expect(res.json).toHaveBeenCalledWith({ version: 'v3.4.0', commit: COMMIT, build: 'https://ci.test/1' })
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
    expect(next).not.toHaveBeenCalled()
  })

  it('reports dev without a release', () => {
    expect(run({ BUILD_COMMIT: COMMIT }).res.json).toHaveBeenCalledWith({ version: 'dev', commit: COMMIT, build: '' })
  })

  it.each([{ path: '/other.json' }, { method: 'POST' }])('passes %o on', (request) => {
    const { res, next } = run({}, request)

    expect(res.json).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledTimes(1)
  })
})
