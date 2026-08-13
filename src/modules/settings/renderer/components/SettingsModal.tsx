import { FormEvent, useEffect, useState } from 'react'
import type { AppConfig } from '../../shared/settings.types'
import type { LogConfig, LogLevel } from '@core/logger/logger.types'

interface Props {
  onClose: () => void
}

const EMPTY: AppConfig = { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', activeTemplateId: null, activeWorldBookId: null }
const LEVEL_LABELS: Record<LogLevel, string> = { debug: 'debug', info: 'info', warn: 'warn', error: 'error', fatal: 'fatal' }

export default function SettingsModal({ onClose }: Props) {
  const [form, setForm] = useState<AppConfig>(EMPTY)
  const [logCfg, setLogCfg] = useState<LogConfig>({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.api.getSettings().then(setForm)
    window.api.getLogConfig().then(setLogCfg)
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await Promise.all([window.api.saveSettings(form), window.api.saveLogConfig(logCfg)])
    setSaved(true)
    setTimeout(onClose, 800)
  }

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>设置</h2>
        <form onSubmit={submit}>
          <label>
            API Key
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder="sk-..."
            />
          </label>
          <label>
            Base URL
            <input
              type="text"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              placeholder="https://api.openai.com/v1"
            />
          </label>
          <label>
            模型
            <input
              type="text"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder="gpt-4o-mini"
            />
          </label>
          <div className="modal-section">
            <h3>日志配置</h3>
            <label>
              Level
              <select value={logCfg.level} onChange={(e) => setLogCfg({ ...logCfg, level: e.target.value as LogLevel })}>
                {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="modal-check">
              <input type="checkbox" checked={logCfg.apiInfo.accessDetails} onChange={(e) => setLogCfg({ ...logCfg, apiInfo: { ...logCfg.apiInfo, accessDetails: e.target.checked } })} />
              日志显示端点与模型
            </label>
            <label className="modal-check">
              <input type="checkbox" checked={logCfg.apiInfo.prompt} onChange={(e) => setLogCfg({ ...logCfg, apiInfo: { ...logCfg.apiInfo, prompt: e.target.checked } })} />
              日志输出温度/重复度/最大token/组合提示词
            </label>
          </div>
          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit">{saved ? '已保存' : '保存'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
