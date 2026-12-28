import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const scriptPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'integration-build-image.sh')

function run(args: string[], extraEnv: Record<string, string> = {}) {
  const env = { ...process.env }
  delete env.CI
  delete env.VOCDONI_SEQUENCER_DEPLOY_KEY
  delete env.SAAS_BACKEND_DEPLOY_KEY
  delete env.VOCDONI_SEQUENCER_TOKEN
  Object.assign(env, extraEnv)
  const res = spawnSync('bash', [scriptPath, ...args], { env, encoding: 'utf8' })
  return { status: res.status, stdout: res.stdout, stderr: res.stderr }
}

describe('integration-build-image.sh', () => {
  it('exits before any git call when saas-backend has no vocdoni-sequencer token in CI', () => {
    for (const extraEnv of [
      { CI: 'true', SAAS_BACKEND_DEPLOY_KEY: 'x' },
      { CI: 'true', SAAS_BACKEND_DEPLOY_KEY: 'x', VOCDONI_SEQUENCER_TOKEN: '' },
      { CI: 'true', SAAS_BACKEND_DEPLOY_KEY: 'x', VOCDONI_SEQUENCER_DEPLOY_KEY: 'x' },
    ]) {
      const res = run(['saas-backend', 'main'], extraEnv)
      expect(res.status).toBe(1)
      expect(res.stdout).toBe('')
      expect(res.stderr).toMatch(/^ERROR: VOCDONI_SEQUENCER_TOKEN is empty: the saas-backend image reads/)
      expect(res.stderr.trim().split('\n')).toHaveLength(1)
    }
  })
})
