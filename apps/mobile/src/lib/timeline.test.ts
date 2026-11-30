import { describe, expect, it } from 'vitest'
import { buildGridRows, dateTime, dayTitle, formatDuration } from './timeline'

const now = new Date(2026, 10, 30, 12, 0) // Mon 30 Nov 2026, local time

function at(y: number, m: number, d: number, h = 10) {
  return new Date(y, m, d, h).toISOString()
}

describe('dayTitle', () => {
  it('names recent days like Google Photos', () => {
    expect(dayTitle(at(2026, 10, 30), now)).toBe('Today')
    expect(dayTitle(at(2026, 10, 29), now)).toBe('Yesterday')
    expect(dayTitle(at(2026, 10, 1), now)).toBe('Sun, 1 Nov')
    expect(dayTitle(at(2025, 11, 25), now)).toBe('25 Dec 2025')
  })

  it('falls back to Recent without a usable date', () => {
    expect(dayTitle(undefined, now)).toBe('Recent')
    expect(dayTitle('not a date', now)).toBe('Recent')
  })
})

describe('buildGridRows', () => {
  it('splits by day and chunks rows by column count', () => {
    const files = [
      { id: 'a', createdAt: at(2026, 10, 30) },
      { id: 'b', createdAt: at(2026, 10, 30) },
      { id: 'c', createdAt: at(2026, 10, 30) },
      { id: 'd', createdAt: at(2026, 10, 30) },
      { id: 'e', createdAt: at(2026, 10, 29) },
    ]
    const rows = buildGridRows(files, 3, now)
    expect(rows.map((r) => (r.type === 'header' ? r.title : r.items.map((i) => i.id).join('')))).toEqual([
      'Today',
      'abc',
      'd',
      'Yesterday',
      'e',
    ])
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length)
  })

  it('puts undated files under one Recent header', () => {
    const rows = buildGridRows([{ id: 'a' }, { id: 'b' }], 3, now)
    expect(rows).toEqual([
      { type: 'header', key: 'h-Recent-a', title: 'Recent' },
      { type: 'row', key: 'row-a', items: [{ id: 'a' }, { id: 'b' }] },
    ])
  })

  it('returns nothing for no files', () => {
    expect(buildGridRows([], 3, now)).toEqual([])
  })
})

describe('formatting', () => {
  it('formats durations', () => {
    expect(formatDuration(7)).toBe('0:07')
    expect(formatDuration(89.4)).toBe('1:29')
    expect(formatDuration(3723)).toBe('1:02:03')
    expect(formatDuration(-1)).toBe('0:00')
  })

  it('formats viewer date and time', () => {
    expect(dateTime(new Date(2026, 10, 1, 21, 4).toISOString())).toEqual({ date: '1 Nov 2026', time: '9:04 pm' })
    expect(dateTime(new Date(2026, 10, 1, 0, 5).toISOString())).toEqual({ date: '1 Nov 2026', time: '12:05 am' })
    expect(dateTime(undefined)).toBeNull()
  })
})
