import { FormEvent, useEffect, useState } from 'react'
import type { AppConfig } from '../../../shared/types'

interface Props {
  onClose: () => void
}

const EMPTY: AppConfig = { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', activeTemplateId: null }

export default function SettingsModal({ onClose }: Props) {
  const [form, setForm] = useState<AppConfig>(EMPTY)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.api.getSettings().then(setForm)
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await window.api.saveSettings(form)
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
