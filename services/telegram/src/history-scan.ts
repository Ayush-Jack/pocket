/**
 * Pages through a chat's history with getChatHistory, newest to oldest.
 *
 * `complete` is true only when the scan reached the start of the chat. Callers may treat a file
 * as gone from Telegram only after a complete scan; a scan cut short by the page or time limit
 * says nothing about older messages. A failed page throws, so a partial result is never mistaken
 * for the whole chat.
 */
export interface HistoryScanOptions {
  pageSize: number
  maxPages: number
  budgetMs: number
  now?: () => number
}

export interface HistoryScanResult {
  messages: unknown[]
  complete: boolean
}

export async function scanHistory(
  fetchPage: (fromMessageId: number, limit: number) => Promise<unknown>,
  options: HistoryScanOptions,
): Promise<HistoryScanResult> {
  const now = options.now ?? Date.now
  const deadline = now() + options.budgetMs
  const messages: unknown[] = []
  let fromMessageId = 0

  for (let page = 0; page < options.maxPages; page += 1) {
    if (page > 0 && now() > deadline) break
    const history = await fetchPage(fromMessageId, options.pageSize)
    const batch =
      history && typeof history === 'object' && Array.isArray((history as Record<string, unknown>).messages)
        ? ((history as Record<string, unknown>).messages as unknown[])
        : []
    // An empty page is TDLib's end of history. An empty first page could also be a chat that
    // has not loaded, so it never counts as a complete scan.
    if (batch.length === 0) return { messages, complete: messages.length > 0 }

    let oldestId = 0
    for (const message of batch) {
      messages.push(message)
      const rawId = message && typeof message === 'object' ? (message as Record<string, unknown>).id : null
      if (typeof rawId === 'number' && Number.isSafeInteger(rawId)) oldestId = rawId
    }
    // No progress: stop rather than loop, and don't claim the scan finished.
    if (!oldestId || oldestId === fromMessageId) break
    fromMessageId = oldestId
  }

  return { messages, complete: false }
}
