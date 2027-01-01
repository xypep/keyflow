import { useEffect, useRef, useState } from 'react'
import { Button, Icon, Keys, Logo, PageHead, Segmented, Switch, confirmDialog, type IconName } from '../components/ui'
import { useEngineState } from '../hooks/useTriggerState'
import { useSettingsStore, type Settings as AllSettings } from '../store/settingsStore'
import { useUiStore } from '../store/uiStore'

const SECTIONS: [string, string, IconName][] = [
  ['general', 'General', 'sliders'], ['appearance', 'Appearance', 'sun'], ['engine', 'Engine', 'cpu'],
  ['storage', 'Storage', 'folder'], ['integrations', 'Integrations', 'send'], ['about', 'About', 'info'],
]

type Toggles = { [K in keyof AllSettings]: AllSettings[K] extends boolean ? K : never }[keyof AllSettings]

export function Settings() {
  const { settingsSection: current, page } = useUiStore()
  const main = useRef<HTMLDivElement>(null)
  // Scrolling to a section passes others
  const jumping = useRef(false)

  const show = (section: string, behavior: ScrollBehavior = 'auto') => {
    useUiStore.setState({ settingsSection: section })
    jumping.current = true
    document.getElementById(`st-${section}`)?.scrollIntoView({ behavior })
    setTimeout(() => { jumping.current = false }, 100)
  }
  useEffect(() => { show(useUiStore.getState().settingsSection) }, [page])

  const onScroll = () => {
    if (jumping.current || !main.current) return
    const top = main.current.getBoundingClientRect().top + 80
    const passed = SECTIONS.filter(([id]) => document.getElementById(`st-${id}`)!.getBoundingClientRect().top <= top)
    useUiStore.setState({ settingsSection: passed[passed.length - 1]?.[0] ?? 'general' })
  }

  const reset = async () => {
    const ok = await confirmDialog({ title: 'Reset all settings?', description: 'Your macros stay. The Telegram token is removed.', confirmLabel: 'Reset', danger: true })
    if (ok) useSettingsStore.getState().resetAll()
  }

  return (
    <div className="scr-settings page">
      <PageHead icon="gear" title="Settings" sub="Changes apply immediately">
        <Button variant="ghost" size="sm" icon="undo" onClick={() => void reset()}>Reset to defaults</Button>
      </PageHead>
      <div className="st-layout">
        <nav className="st-nav" aria-label="Settings sections">
          {SECTIONS.map(([id, label, icon]) => (
            <button key={id} type="button" className="st-nav-item" aria-current={current === id} onClick={() => show(id)}><Icon name={icon} />{label}</button>
          ))}
        </nav>
        <div className="st-main scroll" ref={main} onScroll={onScroll}>
          <div className="st-inner">
            <General />
            <Appearance />
            <Engine />
            <Section id="storage" title="Storage" desc="Everything stays on this computer.">
              <Row label="Data folder" hint="Macros, settings, statistics and versions"><code className="t-mono t-xs">%APPDATA%\KeyFlow</code></Row>
            </Section>
            <Telegram />
            <About />
          </div>
        </div>
      </div>
    </div>
  )
}

function Section({ id, title, desc, children }: { id: string; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="st-sec" id={`st-${id}`} aria-labelledby={`st-${id}-t`}>
      <div className="st-sec-head"><h2 className="st-sec-title" id={`st-${id}-t`}>{title}</h2>{desc && <p className="st-sec-desc">{desc}</p>}</div>
      <div className="panel"><div className="card st-card">{children}</div></div>
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="st-row">
      <div className="st-row-text"><span className="st-row-label">{label}</span>{hint && <span className="st-row-hint">{hint}</span>}</div>
      <div className="st-row-control">{children}</div>
    </div>
  )
}

function ToggleRow({ setting, label, hint }: { setting: Toggles; label: string; hint: string }) {
  const value = useSettingsStore((s) => s[setting])
  const setSetting = useSettingsStore((s) => s.setSetting)
  return <Row label={label} hint={hint}><Switch label={label} checked={value} onChange={(on) => setSetting(setting, on)} /></Row>
}

function General() {
  return (
    <Section id="general" title="General" desc="How KeyFlow behaves in Windows">
      <ToggleRow setting="autoLaunch" label="Start with Windows" hint="KeyFlow starts when you sign in." />
      <ToggleRow setting="closeToTray" label="Close to the tray" hint="The close button hides the window, triggers keep working. When off, it quits KeyFlow." />
      <ToggleRow setting="minimizeToTray" label="Minimize to the tray" hint="The minimize button hides the window as well." />
      <ToggleRow setting="trashImported" label="Clean up the downloads folder" hint="A .keyflow file you opened from there goes to the recycle bin after the import. Files in other folders stay." />
    </Section>
  )
}

function Appearance() {
  const { theme, sidebar, density, setSetting } = useSettingsStore()
  return (
    <Section id="appearance" title="Appearance">
      <Row label="Theme">
        <Segmented label="Theme" value={theme} onChange={(v) => setSetting('theme', v)} options={[{ value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'system', label: 'Windows', icon: 'monitor' }]} />
      </Row>
      <Row label="Sidebar">
        <Segmented label="Sidebar" value={sidebar} onChange={(v) => setSetting('sidebar', v)} options={[{ value: 'expanded', label: 'Expanded' }, { value: 'collapsed', label: 'Icons only' }]} />
      </Row>
      <Row label="Density" hint="Compact shows more rows at once.">
        <Segmented label="Density" value={density} onChange={(v) => setSetting('density', v)} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
      </Row>
      <ToggleRow setting="reduceMotion" label="Reduce motion" hint="Fades instead of movement, also while starting. The setting of Windows always counts." />
    </Section>
  )
}

function Engine() {
  const { engine, emergencyKey } = useUiStore()
  const state = useEngineState(engine === 'connected')
  return (
    <Section id="engine" title="Engine" desc="Runs your macros and listens for triggers">
      <div className="st-engine">
        <span className="st-engine-icon"><Icon name="cpu" /></span>
        <div className="st-engine-text"><b>{state.title}</b><div className="t-xs t-muted">Version {__APP_VERSION__}</div></div>
      </div>
      <Row label="Emergency stop" hint="Ends all macros and releases all keys, in every program.">{emergencyKey ? <Keys keys={emergencyKey} /> : <span className="t-xs t-muted">Not available</span>}</Row>
    </Section>
  )
}

const BOT_STEPS: [string, string?, string?][] = [
  ['Open Telegram and search for', '@BotFather'], ['Send the command', '/newbot'], ['Enter a display name, for example', 'My KeyFlow Bot'],
  ['Enter a username that ends in “bot”, for example', 'mykeyflow_bot'], ['Copy the token BotFather sends you and paste it above'],
]

function Telegram() {
  const token = useSettingsStore((s) => s.telegramBotToken)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const [visible, setVisible] = useState(false)
  return (
    <Section id="integrations" title="Telegram" desc="For Telegram actions and triggers">
      <div className="st-row is-stack">
        <label className="st-row-label" htmlFor="st-token">Bot token</label>
        <div className="st-token">
          <div className="input-wrap grow">
            <input id="st-token" className="input t-mono" type={visible ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder="123456789:ABCdef…" value={token} onChange={(e) => setSetting('telegramBotToken', e.target.value.trim())} />
            <span className="input-trail"><Button variant="ghost" size="sm" icon={visible ? 'eye-off' : 'eye'} tip={visible ? 'Hide' : 'Show'} onClick={() => setVisible(!visible)} /></span>
          </div>
        </div>
        <span className="st-row-hint">{token ? 'Saved as plain text in the data folder. Anyone with this token controls the bot.' : 'Without a token, Telegram actions fail.'}</span>
      </div>
      <details className="st-help" open={!token || undefined}>
        <summary><Icon name="chevron-right" size={12} />How to create a bot</summary>
        <ol>{BOT_STEPS.map(([text, code]) => <li key={text}>{text}{code && <> <code className="t-mono">{code}</code></>}</li>)}</ol>
      </details>
      <details className="st-help">
        <summary><Icon name="chevron-right" size={12} />How to find your chat ID</summary>
        <ol>
          <li>Send any message to your bot</li>
          <li>Open <code className="t-mono">https://api.telegram.org/bot<b>TOKEN</b>/getUpdates</code> in a browser, with your token in place of TOKEN</li>
          <li>Look for <code className="t-mono">"chat":{'{'}"id":123456789</code>. The number is your chat ID.</li>
        </ol>
      </details>
    </Section>
  )
}

function About() {
  const go = useUiStore((s) => s.go)
  return (
    <Section id="about" title="About">
      <div className="st-about">
        <span className="st-about-logo"><Logo size={56} /></span>
        <div className="st-about-text">
          <span className="st-about-name">KeyFlow</span>
          <span className="t-sm t-muted">Version {__APP_VERSION__} · Automation for Windows</span>
          <div className="st-about-actions"><Button size="sm" icon="sparkles" onClick={() => go('loading')}>Replay start animation</Button></div>
        </div>
      </div>
    </Section>
  )
}
