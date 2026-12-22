import { parseRows } from './readRows'

/** Reads a member file's rows off the main thread, so a large file does not freeze the page. */
self.onmessage = (event: MessageEvent<{ bytes: Uint8Array; isCsv: boolean }>) => {
  try {
    self.postMessage(parseRows(event.data.bytes, event.data.isCsv))
  } catch (error) {
    self.postMessage({ ok: false, message: error instanceof Error ? error.message : String(error) })
  }
}
