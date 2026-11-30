import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scanHistory } from './history-scan'

/** A fake chat with message ids total..1, served newest first like getChatHistory. */
function fakeChat(total: number) {
  const calls: number[] = []
  const fetchPage = async (fromMessageId: number, limit: number) => {
    calls.push(fromMessageId)
    const start = fromMessageId === 0 ? total : fromMessageId - 1
    const messages = []
    for (let id = start; id >= 1 && messages.length < limit; id -= 1) messages.push({ id })
    return { messages }
  }
  return { fetchPage, calls }
}

const options = { pageSize: 50, maxPages: 100, budgetMs: 60_000 }

describe('scanHistory', () => {
  it('reads every page and reports a complete scan when it reaches the start', async () => {
    const chat = fakeChat(420)
    const result = await scanHistory(chat.fetchPage, options)
    assert.equal(result.messages.length, 420)
    assert.equal(result.complete, true)
    assert.deepEqual(chat.calls.slice(0, 3), [0, 371, 321])
  })

  it('reports a partial window as incomplete when the page limit is hit', async () => {
    const result = await scanHistory(fakeChat(1000).fetchPage, { ...options, maxPages: 8 })
    assert.equal(result.messages.length, 400)
    assert.equal(result.complete, false)
  })

  it('stops at the time budget and reports incomplete', async () => {
    let clock = 0
    const chat = fakeChat(1000)
    const fetchPage = async (from: number, limit: number) => {
      clock += 1000
      return chat.fetchPage(from, limit)
    }
    const result = await scanHistory(fetchPage, { ...options, budgetMs: 2500, now: () => clock })
    assert.equal(result.complete, false)
    assert.equal(result.messages.length, 150)
  })

  it('throws when any page fails, so no partial list is returned', async () => {
    const chat = fakeChat(500)
    const fetchPage = async (from: number, limit: number) => {
      if (chat.calls.length === 2) throw new Error('FLOOD_WAIT_5')
      return chat.fetchPage(from, limit)
    }
    await assert.rejects(scanHistory(fetchPage, options), /FLOOD_WAIT_5/)
  })

  it('throws when the first page fails', async () => {
    await assert.rejects(
      scanHistory(async () => {
        throw new Error('network')
      }, options),
      /network/,
    )
  })

  it('never treats an empty first page as a complete scan', async () => {
    const result = await scanHistory(async () => ({ messages: [] }), options)
    assert.deepEqual(result, { messages: [], complete: false })
  })

  it('stops without claiming completion when paging makes no progress', async () => {
    const result = await scanHistory(async () => ({ messages: [{ id: 7 }] }), options)
    assert.equal(result.complete, false)
    assert.equal(result.messages.length, 2)
  })
})
