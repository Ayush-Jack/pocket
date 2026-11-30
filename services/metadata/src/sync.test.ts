import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PrismaClient } from '@prisma/client'
import { syncSavedMessagesFiles, type RemoteSavedFile } from './repository'

interface Row {
  id: string
  userId: string
  folderId: string | null
  name: string
  mimeType: string
  size: bigint
  status: string
  thumbnailStatus: string
  telegramChatId: string
  telegramMessageId: string
  telegramFileId: string
  telegramRemoteId: string | null
  createdAt: Date
}

const USER = 'user-1'
const ROOT = 'root-folder'

function row(id: string, messageId: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    userId: USER,
    folderId: ROOT,
    name: `${id}.pdf`,
    mimeType: 'application/pdf',
    size: 1000n,
    status: 'UPLOADED',
    thumbnailStatus: 'MISSING',
    telegramChatId: '42',
    telegramMessageId: messageId,
    telegramFileId: `f-${messageId}`,
    telegramRemoteId: `r-${messageId}`,
    createdAt: new Date(Number(messageId) * 1000),
    ...overrides,
  }
}

function doc(file: Row, overrides: Partial<RemoteSavedFile> = {}): RemoteSavedFile {
  return {
    chatId: file.telegramChatId,
    messageId: file.telegramMessageId,
    fileId: file.telegramFileId,
    remoteId: file.telegramRemoteId,
    uniqueId: `u-${file.telegramMessageId}`,
    name: file.name,
    mimeType: file.mimeType,
    size: Number(file.size),
    ...overrides,
  }
}

/** The handful of prisma.file calls the sync makes, over an in-memory table. */
function fakePrisma(rows: Row[]) {
  let created = 0
  const prisma = {
    file: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        rows.filter((r) => r.userId === where.userId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: Partial<Row> }) => {
        const hit = rows.filter((r) => where.id.in.includes(r.id))
        for (const r of hit) Object.assign(r, data)
        return { count: hit.length }
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const r = rows.find((item) => item.id === where.id)
        if (!r) throw new Error('not found')
        return Object.assign(r, data)
      },
      create: async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> & { uploadJobs?: unknown } }) => {
        const { uploadJobs: _jobs, ...rest } = data
        created += 1
        const r: Row = { ...rest, id: `new-${created}`, createdAt: new Date() }
        rows.push(r)
        return r
      },
    },
  }
  return prisma as unknown as PrismaClient
}

const status = (rows: Row[], id: string) => rows.find((r) => r.id === id)?.status

describe('syncSavedMessagesFiles', () => {
  it('keeps files outside a partial scan window', async () => {
    const old = row('old', '1')
    const recent = row('recent', '900')
    const rows = [old, recent]
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [doc(recent)], { complete: false })
    assert.equal(status(rows, 'old'), 'UPLOADED')
    assert.equal(status(rows, 'recent'), 'UPLOADED')
  })

  it('changes nothing when a failed or empty scan returns no files', async () => {
    const rows = [row('a', '1'), row('b', '2'), row('c', '3')]
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [], { complete: false })
    assert.deepEqual(rows.map((r) => r.status), ['UPLOADED', 'UPLOADED', 'UPLOADED'])
  })

  it('still marks a file deleted when a complete scan no longer finds it', async () => {
    const gone = row('gone', '1')
    const kept = row('kept', '2')
    const rows = [gone, kept]
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [doc(kept)], { complete: true })
    assert.equal(status(rows, 'gone'), 'DELETED')
    assert.equal(status(rows, 'kept'), 'UPLOADED')
  })

  it('restores a row wrongly marked deleted when its message is seen again, keeping its folder', async () => {
    const lost = row('lost', '5', { status: 'DELETED', folderId: 'trips' })
    const rows = [lost]
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [doc(lost)], { complete: false })
    assert.equal(rows.length, 1)
    assert.equal(status(rows, 'lost'), 'UPLOADED')
    assert.equal(rows[0]?.folderId, 'trips')
  })

  it('keeps a file deleted in Pocket deleted, even when the same file is uploaded again', async () => {
    // Pocket deletes the Telegram message (id 5) before marking the row, so it never reappears.
    const deleted = row('deleted', '5', { status: 'DELETED' })
    const rows = [deleted]
    const again = doc(deleted, { messageId: '6', fileId: 'f-6', uniqueId: 'u-6' })
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [again], { complete: true })
    assert.equal(status(rows, 'deleted'), 'DELETED')
    const active = rows.filter((r) => r.status !== 'DELETED')
    assert.equal(active.length, 1)
    assert.equal(active[0]?.telegramMessageId, '6')
  })

  it('does not restore a deleted duplicate while another active row covers the same file', async () => {
    const active = row('active', '5')
    const duplicate = row('duplicate', '5', { status: 'DELETED', createdAt: new Date(1) })
    const rows = [active, duplicate]
    await syncSavedMessagesFiles(fakePrisma(rows), USER, ROOT, [doc(active)], { complete: true })
    assert.equal(status(rows, 'active'), 'UPLOADED')
    assert.equal(status(rows, 'duplicate'), 'DELETED')
  })
})
