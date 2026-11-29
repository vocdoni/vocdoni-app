export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000

/**
 * Registers SIGTERM and SIGINT handlers that stop accepting new connections,
 * wait for in-flight requests to drain, and force-exit if closing hangs.
 *
 * @param {import('node:http').Server} server
 * @param {{
 *   timeoutMs?: number,
 *   processRef?: Pick<NodeJS.Process, 'on' | 'off' | 'exit'>,
 *   logger?: Pick<Console, 'log' | 'error'>,
 * }} [options]
 * @returns {() => void} Cleanup function that removes the registered signal listeners
 */
export function installGracefulShutdown(
  server,
  { timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS, processRef = process, logger = console } = {}
) {
  let shuttingDown = false

  const shutdown = (signal) => {
    if (shuttingDown) return
    shuttingDown = true
    logger.log(`Received ${signal}, shutting down gracefully...`)

    const forceExitTimer = setTimeout(() => {
      logger.error(`Graceful shutdown timed out after ${timeoutMs}ms, forcing exit`)
      processRef.exit(1)
    }, timeoutMs)
    forceExitTimer.unref?.()

    server.close((error) => {
      clearTimeout(forceExitTimer)
      if (error) {
        logger.error('Error during server shutdown:', error)
        processRef.exit(1)
        return
      }
      processRef.exit(0)
    })
  }

  const onSigterm = () => shutdown('SIGTERM')
  const onSigint = () => shutdown('SIGINT')

  processRef.on('SIGTERM', onSigterm)
  processRef.on('SIGINT', onSigint)

  return () => {
    processRef.off('SIGTERM', onSigterm)
    processRef.off('SIGINT', onSigint)
  }
}
