import type { ThumbnailRuntimeConfig } from './runtime-config'

interface RedisResult<T> {
  result: T
}

export interface ThumbnailMeta {
  status: 'PENDING' | 'READY' | 'FAILED' | 'MISSING'
  fileId?: string | null
  mimeType?: string | null
  updatedAt?: string
}

export class ThumbnailCache {
  constructor(private readonly config: ThumbnailRuntimeConfig) {}

  enabled(): boolean {
    return this.config.enabled && this.config.redisUrl.length > 0 && this.config.redisToken.length > 0
  }

  queueEnabled(): boolean {
    return this.enabled() && this.config.queueEnabled
  }

  async getMeta(fileId: string): Promise<ThumbnailMeta | null> {
    if (!this.enabled()) return null
    const value = await this.command<string | null>(['GET', this.metaKey(fileId)])
    if (!value) return null
    try {
      return JSON.parse(value) as ThumbnailMeta
    } catch {
      return null
    }
  }

  async setMeta(fileId: string, meta: ThumbnailMeta): Promise<void> {
    if (!this.enabled()) return
    await this.command(['SETEX', this.metaKey(fileId), String(this.config.metaTtlSec), JSON.stringify(meta)])
  }

  async acquireLock(fileId: string): Promise<boolean> {
    if (!this.enabled()) return false
    const key = this.lockKey(fileId)
    const value = String(Date.now())
    const result = await this.command<string | null>(['SET', key, value, 'EX', String(this.config.lockTtlSec), 'NX'])
    return result === 'OK'
  }

  async releaseLock(fileId: string): Promise<void> {
    if (!this.enabled()) return
    await this.command(['DEL', this.lockKey(fileId)])
  }

  async enqueue(fileId: string): Promise<void> {
    if (!this.queueEnabled()) return
    await this.command(['LPUSH', this.queueKey(), fileId])
  }

  async dequeue(): Promise<string | null> {
    if (!this.queueEnabled()) return null
    return this.command<string | null>(['RPOP', this.queueKey()])
  }

  private metaKey(fileId: string): string {
    return `thumb:meta:${fileId}`
  }

  private lockKey(fileId: string): string {
    return `thumb:lock:${fileId}`
  }

  private queueKey(): string {
    return 'thumb:queue'
  }

  private async command<T>(args: string[]): Promise<T> {
    const path = args.map((part) => encodeURIComponent(part)).join('/')
    const response = await fetch(`${this.config.redisUrl}/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.redisToken}`,
      },
    })
    if (!response.ok) {
      throw new Error(`Redis command failed: ${response.status}`)
    }
    const payload = (await response.json()) as RedisResult<T>
    return payload.result
  }
}
