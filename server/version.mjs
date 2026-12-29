/**
 * Answers GET and HEAD /version.json and passes everything else on. The version is the release the deploy names in
 * RELEASE_VERSION; the commit and the CI run are built into the image.
 * @param {Record<string, string | undefined>} env
 * @returns {import('express').RequestHandler}
 */
export function versionHandler(env = process.env) {
  const body = {
    version: env.RELEASE_VERSION?.trim() || 'dev',
    commit: env.BUILD_COMMIT?.trim() || '',
    build: env.BUILD_URL?.trim() || '',
  }
  return (req, res, next) => {
    if (req.path !== '/version.json' || !['GET', 'HEAD'].includes(req.method)) return next()
    res.setHeader('Cache-Control', 'no-store')
    res.json(body)
  }
}
