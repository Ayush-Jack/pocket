import assert from 'node:assert/strict'
import { createServer, request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it } from 'vitest'
import { DeviceSessions } from './device-sessions'
import { handleRequest, type AppContext } from './server'

function testApp(mode: AppContext['mode']): AppContext {
  return {
    secret: 'test-session-secret',
    sessions: new DeviceSessions(),
    prisma: {} as AppContext['prisma'],
    thumbnailCache: {} as AppContext['thumbnailCache'],
    mode,
    authWorkerUrl: '',
    devices: {} as AppContext['devices'],
    folders: {} as AppContext['folders'],
    profiles: {} as AppContext['profiles'],
    processAvatar: async () => {
      throw new Error('unused')
    },
  }
}

async function withServer(mode: AppContext['mode'], run: (base: string) => Promise<void>): Promise<void> {
  const app = testApp(mode)
  const server = createServer((request, response) => {
    void handleRequest(request, response, app)
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address() as AddressInfo
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

function request(
  base: string,
  method: string,
  pathName: string,
): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  const url = new URL(pathName, base)
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: url.hostname, port: url.port, path: url.pathname, method },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
        )
      },
    )
    req.on('error', reject)
    req.end()
  })
}

describe('HEAD /health and /keepalive', () => {
  for (const mode of ['gateway', 'worker'] as const) {
    for (const pathName of ['/health', '/keepalive']) {
      it(`${mode} ${pathName}: HEAD is 200 with the same headers as GET and no body`, async () => {
        await withServer(mode, async (base) => {
          const get = await request(base, 'GET', pathName)
          const head = await request(base, 'HEAD', pathName)
          assert.equal(get.status, 200)
          assert.equal(head.status, 200)
          assert.equal(get.body.length > 0, true)
          assert.equal(head.body.length, 0)
          assert.equal(get.headers['content-type'], 'application/json; charset=utf-8')
          assert.equal(head.headers['content-type'], get.headers['content-type'])
          assert.equal(head.headers['content-length'], String(get.body.length))
          const payload = JSON.parse(get.body.toString()) as { ok: boolean; mode: string }
          assert.equal(payload.ok, true)
          assert.equal(payload.mode, mode)
        })
      })
    }
  }

  it('gateway HEAD on a non-keepalive path still requires authorization', async () => {
    await withServer('gateway', async (base) => {
      const head = await request(base, 'HEAD', '/')
      assert.equal(head.status, 401)
    })
  })

  it('worker HEAD on an unknown path is still 404', async () => {
    await withServer('worker', async (base) => {
      const head = await request(base, 'HEAD', '/nope')
      assert.equal(head.status, 404)
    })
  })
})
