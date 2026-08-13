import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteFile, ensureDir, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '../../src/core/storage/jsonStorage.service'

describe('jsonStorage', () => {
  let dir: string
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'json-')) })
  afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  it('writes and reads back JSON', async () => {
    const file = join(dir, 'a', 'b.json')
    await writeJsonFile(file, { x: 1 })
    await expect(readJsonFile<{ x: number }>(file)).resolves.toEqual({ x: 1 })
  })

  it('returns null for missing or corrupt file', async () => {
    await expect(readJsonFile(join(dir, 'none.json'))).resolves.toBeNull()
    const bad = join(dir, 'bad.json')
    await writeJsonFile(bad, { x: 1 })
    // 用非 JSON 内容覆盖
    const { writeFile } = await import('fs/promises')
    await writeFile(bad, 'not json')
    await expect(readJsonFile(bad)).resolves.toBeNull()
  })

  it('lists only json files', async () => {
    await writeJsonFile(join(dir, 'x.json'), {})
    await writeJsonFile(join(dir, 'y.txt'), {})
    await expect(listJsonFiles(dir)).resolves.toEqual(['x.json'])
  })

  it('deletes with force semantics', async () => {
    const file = join(dir, 'del.json')
    await writeJsonFile(file, {})
    await deleteFile(file)
    await expect(readJsonFile(file)).resolves.toBeNull()
    await expect(deleteFile(join(dir, 'missing.json'))).resolves.toBeUndefined()
  })

  it('safePath rejects traversal ids', () => {
    expect(() => safePath(dir, 'a/b')).toThrow()
    expect(() => safePath(dir, '..')).toThrow()
    expect(safePath(dir, 'ok')).toBe(join(dir, 'ok.json'))
  })

  it('ensureDir creates nested directories', async () => {
    await ensureDir(join(dir, 'deep', 'nest'))
    const { access } = await import('fs/promises')
    await expect(access(join(dir, 'deep', 'nest'))).resolves.toBeUndefined()
  })
})
