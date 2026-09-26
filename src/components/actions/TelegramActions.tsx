import { useState } from 'react'
import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { useSettingsStore } from '../../store/settingsStore'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

// ── Setup banner shown when token is missing ──────────────────

function TokenWarning() {
  const token = useSettingsStore((s) => s.telegramBotToken)
  if (token) return null
  return (
    <div style={{
      padding: '8px 10px',
      background: `${theme.warning}18`,
      border: `1px solid ${theme.warning}44`,
      borderRadius: theme.radius,
      fontSize: '11px',
      color: theme.warning,
      marginBottom: '4px',
      lineHeight: '1.5',
    }}>
      <strong>Bot token missing.</strong> Go to <strong>Settings → Integrations</strong> to paste
      your BotFather token first.
    </div>
  )
}

// ── Chat-ID helper that appears when the field is empty ───────

function ChatIdHelper() {
  const [open, setOpen] = useState(false)
  const token = useSettingsStore((s) => s.telegramBotToken)

  const updatesUrl = token
    ? `https://api.telegram.org/bot${token}/getUpdates`
    : 'https://api.telegram.org/botYOUR_TOKEN/getUpdates'

  return (
    <div style={{ marginTop: '2px' }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          background: 'none',
          border: 'none',
          color: '#27a7e7',
          fontSize: '11px',
          cursor: 'pointer',
          padding: '0',
          textDecoration: 'underline',
          textUnderlineOffset: '2px',
        }}
      >
        {open ? '▲ Hide' : '▼ How do I find my Chat ID?'}
      </button>

      {open && (
        <div style={{
          marginTop: '8px',
          padding: '12px 14px',
          background: theme.bgInput,
          border: `1px solid #27a7e755`,
          borderRadius: '6px',
          fontSize: '12px',
          color: theme.text,
          lineHeight: '1.7',
        }}>
          <div style={{ fontWeight: 600, color: theme.textBright, marginBottom: '8px' }}>
            Find your Chat ID in 3 steps:
          </div>

          {[
            'Open Telegram and send any message to your bot',
            'Click the button below to open the getUpdates URL in your browser',
            'Look for "chat":{"id": XXXXXXXX} — that number is your Chat ID',
          ].map((step, i) => (
            <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '5px' }}>
              <span style={{
                width: '18px', height: '18px', borderRadius: '50%',
                background: '#27a7e7', color: '#fff',
                fontSize: '10px', fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, marginTop: '2px',
              }}>{i + 1}</span>
              <span>{step}</span>
            </div>
          ))}

          <button
            onClick={() => {
              if (window.keyflow?.app?.openExternal) {
                window.keyflow.app.openExternal(updatesUrl)
              } else {
                window.open(updatesUrl, '_blank')
              }
            }}
            style={{
              marginTop: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 12px',
              background: '#27a7e7',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontSize: '12px',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            ↗ Open getUpdates in browser
          </button>

          <div style={{
            marginTop: '10px',
            padding: '7px 10px',
            background: '#ffffff08',
            borderRadius: '4px',
            fontFamily: 'Consolas, monospace',
            fontSize: '11px',
            color: theme.textDim,
            wordBreak: 'break-all',
          }}>
            Response will look like:<br />
            <span style={{ color: '#27a7e7' }}>
              {'{"ok":true,"result":[{"message":{"chat":{"id":'}
              <span style={{ color: theme.textBright, fontWeight: 700 }}>123456789</span>
              {'}}}}]}'}
            </span>
          </div>

          {!token && (
            <div style={{ marginTop: '8px', fontSize: '11px', color: theme.warning }}>
              ⚠ Set your bot token in Settings → Integrations first so the URL above is correct.
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Shared Chat ID row with inline helper ─────────────────────

function ChatIdRow({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Chat ID:</label>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. 123456789 or @channelname"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      {!value && <ChatIdHelper />}
    </div>
  )
}

// ── Action configs ────────────────────────────────────────────

export function TelegramActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'telegram_send_message':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <ChatIdRow
            value={(action.params.chatId as string) || ''}
            onChange={(chatId) => onChange({ chatId })}
          />
          <label style={requiredLabelStyle}>Message text: <span style={{ color: theme.error, fontSize: '10px' }}>*</span></label>
          <textarea
            value={(action.params.text as string) || ''}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="Type your message here... Supports {{variable}} tokens."
            rows={4}
            style={{ ...textareaStyle, width: '100%', boxSizing: 'border-box' }}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Parse mode:</label>
            <select
              value={(action.params.parseMode as string) || 'HTML'}
              onChange={(e) => onChange({ parseMode: e.target.value })}
              style={selectStyle}
            >
              <option value="HTML">HTML</option>
              <option value="Markdown">Markdown</option>
              <option value="">Plain text</option>
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params.disableNotification as boolean) || false}
              onChange={(e) => onChange({ disableNotification: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Silent message (no notification sound)
          </label>
        </div>
      )

    case 'telegram_read_messages':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <ChatIdRow
            value={(action.params.chatId as string) || ''}
            onChange={(chatId) => onChange({ chatId })}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Limit:</label>
            <input
              type="number"
              min={1}
              max={100}
              value={(action.params.limit as number) || 10}
              onChange={(e) => onChange({ limit: parseInt(e.target.value) || 10 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || 'telegramMessages'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '180px' }}
            />
          </div>
          <div style={{ fontSize: '10px', color: theme.textMuted }}>
            Result: JSON array with fields message_id, from, text, date, chat_id
          </div>
        </div>
      )

    case 'telegram_send_photo':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <ChatIdRow
            value={(action.params.chatId as string) || ''}
            onChange={(chatId) => onChange({ chatId })}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Photo path:</label>
            <PathInput
              value={(action.params.photoPath as string) || ''}
              onChange={(photoPath) => onChange({ photoPath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Caption:</label>
            <input
              value={(action.params.caption as string) || ''}
              onChange={(e) => onChange({ caption: e.target.value })}
              placeholder="Optional caption"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )

    case 'telegram_send_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <ChatIdRow
            value={(action.params.chatId as string) || ''}
            onChange={(chatId) => onChange({ chatId })}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>File path:</label>
            <PathInput
              value={(action.params.filePath as string) || ''}
              onChange={(filePath) => onChange({ filePath })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Caption:</label>
            <input
              value={(action.params.caption as string) || ''}
              onChange={(e) => onChange({ caption: e.target.value })}
              placeholder="Optional caption"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )

    case 'telegram_get_updates':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Limit:</label>
            <input
              type="number"
              min={1}
              max={100}
              value={(action.params.limit as number) || 10}
              onChange={(e) => onChange({ limit: parseInt(e.target.value) || 10 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Timeout (seconds):</label>
            <input
              type="number"
              min={0}
              max={60}
              value={(action.params.timeout as number) || 0}
              onChange={(e) => onChange({ timeout: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <span style={{ fontSize: '10px', color: theme.textMuted }}>0 = poll once, &gt;0 = wait N seconds</span>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || 'telegramUpdates'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '180px' }}
            />
          </div>
          <div style={{ fontSize: '10px', color: theme.textMuted }}>
            Fetches new messages sent to your bot. Use in a loop to continuously monitor.
          </div>
        </div>
      )

    case 'telegram_reply_to_message':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <TokenWarning />
          <ChatIdRow
            value={(action.params.chatId as string) || ''}
            onChange={(chatId) => onChange({ chatId })}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Reply to message ID:</label>
            <input
              value={(action.params.messageId as string) || ''}
              onChange={(e) => onChange({ messageId: e.target.value })}
              placeholder="e.g. 42 or {{variable}}"
              style={{ ...inputStyle, width: '180px' }}
            />
          </div>
          <label style={requiredLabelStyle}>Reply text: <span style={{ color: theme.error, fontSize: '10px' }}>*</span></label>
          <textarea
            value={(action.params.text as string) || ''}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="Type your reply here..."
            rows={3}
            style={{ ...textareaStyle, width: '100%', boxSizing: 'border-box' }}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Parse mode:</label>
            <select
              value={(action.params.parseMode as string) || 'HTML'}
              onChange={(e) => onChange({ parseMode: e.target.value })}
              style={selectStyle}
            >
              <option value="HTML">HTML</option>
              <option value="Markdown">Markdown</option>
              <option value="">Plain text</option>
            </select>
          </div>
        </div>
      )

    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const requiredLabelStyle: React.CSSProperties = { fontSize: '11px', color: theme.text, fontWeight: 600 }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '60px', padding: '8px' }
