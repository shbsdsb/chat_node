import { promises as fs } from 'fs'
import { join } from 'path'

/** 确保目录存在(递归)。 */
export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
}

/** 读取 JSON 文件;不存在或解析失败返回 null(不抛错)。 */
export async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, 'utf-8')
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** 写入 JSON 文件(自动 ensureDir 父目录)。 */
export async function writeJsonFile<T>(file: string, value: T): Promise<void> {
  await fs.mkdir(join(file, '..'), { recursive: true })
  await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf-8')
}

/** 删除文件(不存在不报错)。 */
export async function deleteFile(file: string): Promise<void> {
  await fs.rm(file, { force: true })
}

/** 列出目录下全部 .json 文件名(不含路径)。 */
export async function listJsonFiles(dir: string): Promise<string[]> {
  await fs.mkdir(dir, { recursive: true })
  const files = await fs.readdir(dir)
  return files.filter((f) => f.endsWith('.json'))
}

/** 校验 id 并拼出安全路径;非法 id 抛错。 */
export function safePath(baseDir: string, id: string, ext = '.json'): string {
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error(`Invalid id: ${id}`)
  }
  return join(baseDir, `${id}${ext}`)
}
