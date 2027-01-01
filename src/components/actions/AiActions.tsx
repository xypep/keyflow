import { useEffect, useId } from 'react'
import { AI_PROVIDERS, type AiProvider } from '../../models/ai'
import { useApiKeyStore } from '../../store/apiKeyStore'
import type { MacroAction } from '../../store/macroStore'
import { useUiStore } from '../../store/uiStore'
import { Button, Icon } from '../ui'
import { infoStyle, inputStyle, labelStyle, numInputStyle, requiredLabelStyle, selectStyle, textareaStyle } from './styles'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

const row = { display: 'flex', gap: '8px', alignItems: 'center' } as const
const name = { ...labelStyle, width: '90px', flexShrink: 0 } as const

export function AiActionConfig({ action, onChange }: ActionConfigProps) {
  const models = useId()
  switch (action.type) {
    case 'ask_ai': {
      const provider = (action.params.provider as AiProvider) || 'claude'
      const info = AI_PROVIDERS[provider] ?? AI_PROVIDERS.claude
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={row}>
            <label style={name}>Service:</label>
            <select
              aria-label="AI service"
              value={provider}
              // The models of the other service do not exist here
              onChange={(e) => onChange({ provider: e.target.value, model: AI_PROVIDERS[e.target.value as AiProvider].models[0] })}
              style={{ ...selectStyle, flex: 1 }}
            >
              {Object.entries(AI_PROVIDERS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <KeyNote provider={provider} />
          <div style={row}>
            <label style={name}>Model:</label>
            <input
              aria-label="Model"
              list={models}
              spellCheck={false}
              value={(action.params.model as string) ?? ''}
              onChange={(e) => onChange({ model: e.target.value })}
              placeholder={info.models[0]}
              style={{ ...inputStyle, flex: 1 }}
            />
            <datalist id={models}>{info.models.map((m) => <option key={m} value={m} />)}</datalist>
          </div>
          {provider === 'ollama' && (
            <div style={row}>
              <label style={name}>Address:</label>
              <input
                aria-label="Address of Ollama"
                spellCheck={false}
                value={(action.params.ollamaUrl as string) ?? ''}
                onChange={(e) => onChange({ ollamaUrl: e.target.value })}
                placeholder="http://localhost:11434"
                style={{ ...inputStyle, flex: 1 }}
              />
            </div>
          )}
          <label style={requiredLabelStyle}>Question:</label>
          <textarea
            aria-label="Question"
            value={(action.params.prompt as string) || ''}
            onChange={(e) => onChange({ prompt: e.target.value })}
            placeholder="Summarize this text in three sentences: %selection%"
            style={{ ...textareaStyle, minHeight: '90px' }}
          />
          <label style={labelStyle}>Instructions for every answer (optional):</label>
          <textarea
            aria-label="Instructions"
            value={(action.params.system as string) || ''}
            onChange={(e) => onChange({ system: e.target.value })}
            placeholder="Answer in German, without an introduction."
            style={textareaStyle}
          />
          <div style={row}>
            <label style={name}>Store in:</label>
            <input aria-label="Store in" value={(action.params.variable as string) ?? ''} onChange={(e) => onChange({ variable: e.target.value })} placeholder="aiAnswer" style={{ ...inputStyle, width: '140px' }} />
          </div>
          <div style={row}>
            <label style={name}>Give up after:</label>
            <input aria-label="Give up after seconds" type="number" min={1} max={3600} value={Number(action.params.timeoutSeconds ?? 300)} onChange={(e) => onChange({ timeoutSeconds: Number(e.target.value) })} style={numInputStyle} />
            <span style={labelStyle}>seconds</span>
          </div>
        </div>
      )
    }
    default:
      return null
  }
}

/** Where the text goes, and what is missing for it */
function KeyNote({ provider }: { provider: AiProvider }) {
  const { saved, load } = useApiKeyStore()
  useEffect(() => { void load() }, [load])
  if (provider === 'ollama') return <p style={{ ...infoStyle, margin: 0 }}>Ollama runs on your own computer and needs no key.</p>
  if (!saved || saved[provider]) return null
  return (
    <p className="tr-note tr-error" role="alert">
      <Icon name="alert-circle" size={14} />
      <span>There is no API key for {AI_PROVIDERS[provider].label} yet.</span>
      <Button size="sm" onClick={() => { useUiStore.setState({ settingsSection: 'ai' }); useUiStore.getState().go('settings') }}>Add key</Button>
    </p>
  )
}
