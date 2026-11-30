/**
 * Generates video thumbnails one at a time and remembers them for the app session.
 * Pure (no React Native imports) so it can be unit tested; the native generator is injected.
 */
export function createThumbnailQueue<T>(generate: (id: string) => Promise<T>) {
  const done = new Map<string, T | null>()
  const pending = new Map<string, Promise<T | null>>()
  let tail: Promise<unknown> = Promise.resolve()

  function get(id: string): Promise<T | null> {
    if (done.has(id)) return Promise.resolve(done.get(id) ?? null)
    const running = pending.get(id)
    if (running) return running
    // Chain on the previous job so only one video is probed at a time.
    const job = tail.then(() => generate(id)).then(
      (value) => value,
      () => null,
    )
    tail = job
    const tracked = job.then((value) => {
      done.set(id, value)
      pending.delete(id)
      return value
    })
    pending.set(id, tracked)
    return tracked
  }

  /** Cached value without starting work (undefined when never generated). */
  function peek(id: string): T | null | undefined {
    return done.get(id)
  }

  return { get, peek }
}
