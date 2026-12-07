import { describe, expect, it } from 'vitest'
import type { FontEntry } from '@shared/fonts/types'
import { familiesBySource, folderName, inSource } from '@/lib/fontSources'

const face = (family: string, kind: 'system' | 'imported', path: string) =>
  ({ family, displayName: family, origin: { kind, path, faceIndex: 0 } }) as FontEntry

describe('familiesBySource', () => {
  it('credits a family to its own folder, not to a neighbour sharing the prefix', () => {
    const folders = ['/fonts/cjk', '/fonts/cjk-extra']
    const by = familiesBySource([face('A', 'imported', '/fonts/cjk-extra/a.ttf')], folders)

    expect([...by.folders.get('/fonts/cjk')!]).toEqual([])
    expect([...by.folders.get('/fonts/cjk-extra')!]).toEqual(['A'])
  })

  it('gives a face reachable from two folders to the first one listed', () => {
    const folders = ['/fonts', '/fonts/cjk']
    const entry = face('A', 'imported', '/fonts/cjk/a.ttf')

    expect(inSource(entry, { kind: 'folder', path: '/fonts' }, folders)).toBe(true)
    expect(inSource(entry, { kind: 'folder', path: '/fonts/cjk' }, folders)).toBe(false)
  })

  it('keeps platform families apart from imported ones', () => {
    const by = familiesBySource([face('Sys', 'system', '/usr/share/fonts/s.ttf'), face('Mine', 'imported', '/mine/m.ttf')], ['/mine'])

    expect([...by.system]).toEqual(['Sys'])
    expect([...by.folders.get('/mine')!]).toEqual(['Mine'])
  })
})

describe('folderName', () => {
  it('names a folder by its last segment, whichever separator ends it', () => {
    expect(folderName('/work/字體庫/英文/')).toBe('英文')
    expect(folderName('C:\\Fonts\\Mine')).toBe('Mine')
  })
})
