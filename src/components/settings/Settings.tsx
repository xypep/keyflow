import { useSettingsStore } from '../../store/settingsStore'
import { theme } from '../../styles/theme'

const sectionStyle: React.CSSProperties = {
  marginBottom: '24px',
}

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '13px',
  fontWeight: 600,
  color: theme.textBright,
  marginBottom: '12px',
  textTransform: 'uppercase' as const,
  letterSpacing: '0.5px',
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '8px 0',
  borderBottom: `1px solid ${theme.border}`,
}

const labelStyle: React.CSSProperties = {
  fontSize: '13px',
  color: theme.text,
}

const descStyle: React.CSSProperties = {
  fontSize: '11px',
  color: theme.textDim,
  marginTop: '2px',
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div
      onClick={() => onChange(!checked)}
      style={{
        width: '36px',
        height: '20px',
        borderRadius: '10px',
        background: checked ? theme.accent : theme.bgInput,
        cursor: 'pointer',
        position: 'relative',
        transition: 'background 0.2s',
        flexShrink: 0,
      }}
    >
      <div style={{
        width: '16px',
        height: '16px',
        borderRadius: '50%',
        background: '#fff',
        position: 'absolute',
        top: '2px',
        left: checked ? '18px' : '2px',
        transition: 'left 0.2s',
      }} />
    </div>
  )
}

export function Settings() {
  const store = useSettingsStore()

  return (
    <div style={{
      height: '100%',
      overflow: 'auto',
      padding: '24px 32px',
      background: theme.bg,
    }}>
      <h2 style={{ fontSize: '18px', fontWeight: 600, color: theme.textBright, marginBottom: '24px' }}>
        Settings
      </h2>

      {/* General */}
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>General</div>

        <div style={rowStyle}>
          <div>
            <div style={labelStyle}>Launch at startup</div>
            <div style={descStyle}>Automatically start KeyFlow when Windows starts</div>
          </div>
          <Toggle checked={store.autoLaunch} onChange={(v) => store.setSetting('autoLaunch', v)} />
        </div>

        <div style={rowStyle}>
          <div>
            <div style={labelStyle}>Minimize to tray</div>
            <div style={descStyle}>Keep running in system tray when minimized</div>
          </div>
          <Toggle checked={store.minimizeToTray} onChange={(v) => store.setSetting('minimizeToTray', v)} />
        </div>

        <div style={rowStyle}>
          <div>
            <div style={labelStyle}>Close to tray</div>
            <div style={descStyle}>Minimize to tray instead of quitting when closing the window</div>
          </div>
          <Toggle checked={store.closeToTray} onChange={(v) => store.setSetting('closeToTray', v)} />
        </div>
      </div>

      {/* Storage */}
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Storage</div>

        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={labelStyle}>Macro save location</div>
            <div style={descStyle}>
              {store.macroSavePath || 'Default (app data directory)'}
            </div>
          </div>
          <button
            onClick={async () => {
              if (window.keyflow?.app?.selectFolder) {
                const folder = await window.keyflow.app.selectFolder()
                if (folder) store.setSetting('macroSavePath', folder)
              }
            }}
            style={{
              padding: '4px 12px',
              fontSize: '12px',
              background: theme.bgInput,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              borderRadius: theme.radius,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Browse...
          </button>
        </div>
      </div>

      {/* Integrations */}
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Integrations</div>

        {/* Telegram */}
        <div style={{ paddingBottom: '20px', borderBottom: `1px solid ${theme.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '18px' }}>✈</span>
            <span style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>Telegram Bot</span>
            {store.telegramBotToken && (
              <span style={{
                fontSize: '11px',
                color: theme.success,
                background: `${theme.success}22`,
                borderRadius: '4px',
                padding: '1px 7px',
              }}>● Connected</span>
            )}
          </div>

          {/* Step-by-step setup */}
          {!store.telegramBotToken && (
            <div style={{
              background: theme.bgInput,
              border: `1px solid ${theme.border}`,
              borderRadius: '6px',
              padding: '14px 16px',
              marginBottom: '12px',
              fontSize: '12px',
              color: theme.text,
              lineHeight: '1.7',
            }}>
              <div style={{ fontWeight: 600, color: theme.textBright, marginBottom: '10px' }}>
                How to set up your Telegram bot:
              </div>
              {[
                { n: 1, text: 'Open Telegram and search for', code: '@BotFather' },
                { n: 2, text: 'Send the command', code: '/newbot' },
                { n: 3, text: 'Enter a display name, e.g.', code: 'My KeyFlow Bot' },
                { n: 4, text: 'Enter a username (must end in', code: 'bot)', suffix: ' e.g. mykeyflow_bot' },
                { n: 5, text: 'Copy the token BotFather sends you and paste it below', code: null },
              ].map(({ n, text, code, suffix }) => (
                <div key={n} style={{ display: 'flex', gap: '10px', marginBottom: '6px' }}>
                  <span style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    background: '#27a7e7',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: '1px',
                  }}>{n}</span>
                  <span>
                    {text}{' '}
                    {code && <code style={{ background: '#27a7e722', color: '#27a7e7', padding: '1px 5px', borderRadius: '3px', fontFamily: 'Consolas, monospace' }}>{code}</code>}
                    {suffix}
                  </span>
                </div>
              ))}

              <div style={{ marginTop: '12px', padding: '10px 12px', background: '#27a7e711', borderRadius: '4px', borderLeft: '3px solid #27a7e7' }}>
                <div style={{ fontWeight: 600, marginBottom: '4px', color: theme.textBright }}>Getting your Chat ID</div>
                <div style={{ color: theme.textDim }}>
                  Start a chat with your bot, send any message, then open:
                </div>
                <code style={{ display: 'block', marginTop: '4px', wordBreak: 'break-all', color: '#27a7e7', fontFamily: 'Consolas, monospace', fontSize: '11px' }}>
                  https://api.telegram.org/bot<span style={{ color: theme.textBright }}>YOUR_TOKEN</span>/getUpdates
                </code>
                <div style={{ color: theme.textDim, marginTop: '4px' }}>
                  Look for <code style={{ color: '#27a7e7', fontFamily: 'monospace' }}>"chat":{'{'}  "id": 123456789 {'}'}</code> — that number is your Chat ID.
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '440px' }}>
            <label style={{ fontSize: '12px', color: theme.textDim }}>Bot Token</label>
            <input
              type="password"
              value={store.telegramBotToken}
              onChange={(e) => store.setSetting('telegramBotToken', e.target.value)}
              placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyz"
              style={{
                width: '100%',
                padding: '7px 10px',
                background: theme.bgInput,
                border: `1px solid ${store.telegramBotToken ? theme.success : theme.borderLight}`,
                borderRadius: theme.radius,
                color: theme.textBright,
                fontSize: '13px',
                fontFamily: 'Consolas, monospace',
                outline: 'none',
                transition: 'border-color 0.2s',
              }}
            />
            {store.telegramBotToken ? (
              <div style={{ fontSize: '11px', color: theme.success }}>
                ✓ Token saved — Telegram actions and triggers are ready
              </div>
            ) : (
              <div style={{ fontSize: '11px', color: theme.textDim }}>
                Paste the token from BotFather here
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Development */}
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Development</div>

        <div style={rowStyle}>
          <div>
            <div style={labelStyle}>Developer Tools</div>
            <div style={descStyle}>Open Chromium DevTools for debugging</div>
          </div>
          <Toggle checked={store.devToolsOpen} onChange={(v) => store.setSetting('devToolsOpen', v)} />
        </div>
      </div>

      {/* About */}
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>About</div>

        <div style={{ ...rowStyle, borderBottom: 'none' }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>KeyFlow</div>
            <div style={descStyle}>Version 0.1.0</div>
            <div style={{ ...descStyle, marginTop: '4px' }}>
              Keyboard Maestro-inspired automation for Windows
            </div>
          </div>
        </div>
      </div>

      {/* Reset */}
      <div style={{ marginTop: '16px' }}>
        <button
          onClick={() => {
            if (confirm('Reset all settings to defaults?')) {
              store.resetAll()
            }
          }}
          style={{
            padding: '6px 16px',
            fontSize: '12px',
            background: 'transparent',
            color: theme.error,
            border: `1px solid ${theme.error}`,
            borderRadius: theme.radius,
            cursor: 'pointer',
          }}
        >
          Reset to Defaults
        </button>
      </div>
    </div>
  )
}
