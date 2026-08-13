import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSettingsService } from '../../src/modules/settings/main/services/settings.service'
import { DEFAULT_CONFIG } from '../../src/modules/settings/shared/settings.types'

let dir: string
let service: ReturnType<typeof createSettingsService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-set-'))
  service = createSettingsService(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('settingsService', () => {
  it('loadConfig returns DEFAULT_CONFIG when file missing', async () => {
    expect(await service.loadConfig()).toEqual(DEFAULT_CONFIG)
  })

  it('saves and loads config', async () => {
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3', activeTemplateId: 't1', activeWorldBookId: null }
    await service.saveConfig(cfg)
    expect(await service.loadConfig()).toEqual(cfg)
  })

  it('loadConfig includes activeTemplateId and activeWorldBookId default null', async () => {
    const cfg = await service.loadConfig()
    expect(cfg.activeTemplateId).toBeNull()
    expect(cfg.activeWorldBookId).toBeNull()
  })

  it('saveConfig persists activeTemplateId', async () => {
    const cfg = await service.loadConfig()
    await service.saveConfig({ ...cfg, activeTemplateId: 't1' })
    expect((await service.loadConfig()).activeTemplateId).toBe('t1')
  })

  it('loadLogConfig returns DEFAULT_LOG_CONFIG when file missing', async () => {
    expect(await service.loadLogConfig()).toEqual({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
  })

  it('saves and loads logConfig', async () => {
    const cfg = { level: 'debug' as const, apiInfo: { accessDetails: false, prompt: false } }
    await service.saveLogConfig(cfg)
    expect(await service.loadLogConfig()).toEqual(cfg)
  })
})
