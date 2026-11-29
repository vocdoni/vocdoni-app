import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SHUTDOWN_TIMEOUT_MS, installGracefulShutdown } from './graceful-shutdown.mjs'

function createFakeProcess() {
  const emitter = new EventEmitter()
  return {
    emitter,
    on: emitter.on.bind(emitter),
    off: emitter.off.bind(emitter),
    exit: vi.fn(),
  }
}

function createFakeLogger() {
  return {
    log: vi.fn(),
    error: vi.fn(),
  }
}

describe('installGracefulShutdown', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(['SIGTERM', 'SIGINT'] as const)('closes the server and exits with 0 on %s', (signal) => {
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    const close = vi.fn((cb?: (err?: Error) => void) => cb?.())

    installGracefulShutdown({ close } as never, { processRef: processRef as never, logger })

    processRef.emitter.emit(signal)

    expect(close).toHaveBeenCalledTimes(1)
    expect(processRef.exit).toHaveBeenCalledWith(0)
    expect(logger.log).toHaveBeenCalledWith(`Received ${signal}, shutting down gracefully...`)
  })

  it('ignores duplicate signals once shutdown has started', () => {
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    let finishClose: (() => void) | undefined
    const close = vi.fn((cb?: (err?: Error) => void) => {
      finishClose = () => cb?.()
    })

    installGracefulShutdown({ close } as never, { processRef: processRef as never, logger })

    processRef.emitter.emit('SIGTERM')
    processRef.emitter.emit('SIGTERM')
    processRef.emitter.emit('SIGINT')

    expect(close).toHaveBeenCalledTimes(1)
    expect(processRef.exit).not.toHaveBeenCalled()

    finishClose?.()
    expect(processRef.exit).toHaveBeenCalledTimes(1)
    expect(processRef.exit).toHaveBeenCalledWith(0)
  })

  it('exits with 1 when server.close fails', () => {
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    const error = new Error('close failed')
    const close = vi.fn((cb?: (err?: Error) => void) => cb?.(error))

    installGracefulShutdown({ close } as never, { processRef: processRef as never, logger })

    processRef.emitter.emit('SIGTERM')

    expect(logger.error).toHaveBeenCalledWith('Error during server shutdown:', error)
    expect(processRef.exit).toHaveBeenCalledWith(1)
  })

  it('force-exits with 1 after the timeout if server.close hangs', () => {
    vi.useFakeTimers()
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    const close = vi.fn()

    installGracefulShutdown({ close } as never, {
      timeoutMs: DEFAULT_SHUTDOWN_TIMEOUT_MS,
      processRef: processRef as never,
      logger,
    })

    processRef.emitter.emit('SIGTERM')

    vi.advanceTimersByTime(DEFAULT_SHUTDOWN_TIMEOUT_MS - 1)
    expect(processRef.exit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(processRef.exit).toHaveBeenCalledWith(1)
    expect(logger.error).toHaveBeenCalledWith(
      `Graceful shutdown timed out after ${DEFAULT_SHUTDOWN_TIMEOUT_MS}ms, forcing exit`
    )
  })

  it('clears the force-exit timer when server.close finishes in time', () => {
    vi.useFakeTimers()
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    const close = vi.fn((cb?: (err?: Error) => void) => cb?.())

    installGracefulShutdown({ close } as never, {
      timeoutMs: 5_000,
      processRef: processRef as never,
      logger,
    })

    processRef.emitter.emit('SIGTERM')
    expect(processRef.exit).toHaveBeenCalledWith(0)

    vi.advanceTimersByTime(10_000)
    expect(processRef.exit).toHaveBeenCalledTimes(1)
  })

  it('removes signal listeners when the returned cleanup function is called', () => {
    const processRef = createFakeProcess()
    const logger = createFakeLogger()
    const close = vi.fn()

    const uninstall = installGracefulShutdown({ close } as never, { processRef: processRef as never, logger })
    uninstall()

    processRef.emitter.emit('SIGTERM')
    processRef.emitter.emit('SIGINT')

    expect(close).not.toHaveBeenCalled()
    expect(processRef.exit).not.toHaveBeenCalled()
  })
})
