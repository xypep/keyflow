import { useState } from 'react'
import { theme } from '../../styles/theme'
import type { TestAction, TestRun } from '../../store/testStore'

interface ComparisonViewProps {
  currentRun: TestRun
  previousRun: TestRun | null
  expectedActions: { type: string; description: string }[]
}

export function ComparisonView({ currentRun, previousRun, expectedActions }: ComparisonViewProps) {
  const [tab, setTab] = useState<'expected' | 'previous'>('expected')

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${theme.border}`,
      height: '100%',
    }}>
      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '2px',
        padding: '6px 8px',
        borderBottom: `1px solid ${theme.border}`,
      }}>
        <TabButton
          label="Expected vs Actual"
          active={tab === 'expected'}
          onClick={() => setTab('expected')}
        />
        <TabButton
          label="Previous vs Current"
          active={tab === 'previous'}
          onClick={() => setTab('previous')}
        />
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {tab === 'expected' ? (
          <ExpectedVsActual
            expected={expectedActions}
            actual={currentRun.actions}
          />
        ) : (
          <PreviousVsCurrent
            previous={previousRun}
            current={currentRun}
          />
        )}
      </div>
    </div>
  )
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '3px 10px',
        fontSize: '11px',
        borderRadius: theme.radius,
        border: active ? `1px solid ${theme.borderLight}` : '1px solid transparent',
        background: active ? theme.bgActive : 'transparent',
        color: active ? theme.textBright : theme.textDim,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
}

function ExpectedVsActual({
  expected,
  actual,
}: {
  expected: { type: string; description: string }[]
  actual: TestAction[]
}) {
  const maxLen = Math.max(expected.length, actual.length)

  if (maxLen === 0) {
    return <EmptyMessage text="No actions to compare" />
  }

  return (
    <div>
      {/* Header */}
      <div style={{
        display: 'flex',
        padding: '4px 12px',
        borderBottom: `1px solid ${theme.border}`,
        fontSize: '10px',
        fontWeight: 600,
        color: theme.textDim,
      }}>
        <span style={{ width: '20px' }}>#</span>
        <span style={{ flex: 1 }}>Expected</span>
        <span style={{ flex: 1 }}>Actual</span>
        <span style={{ width: '50px', textAlign: 'center' }}>Match</span>
      </div>

      {Array.from({ length: maxLen }, (_, i) => {
        const exp = expected[i]
        const act = actual[i]
        const match = exp && act && exp.type === act.actionType
        const rowColor = !exp || !act ? '#FBF1DE' : match ? '#EAF4EA' : '#FBE7E7'

        return (
          <div key={i} style={{
            display: 'flex',
            padding: '3px 12px',
            borderBottom: `1px solid ${theme.border}`,
            fontSize: '11px',
            background: rowColor,
          }}>
            <span style={{ width: '20px', color: theme.textMuted }}>{i + 1}</span>
            <span style={{ flex: 1, color: exp ? theme.text : theme.textMuted }}>
              {exp ? exp.description || exp.type : '—'}
            </span>
            <span style={{
              flex: 1,
              color: act
                ? act.status === 'error' ? theme.error : theme.text
                : theme.textMuted,
            }}>
              {act ? act.description : '—'}
            </span>
            <span style={{
              width: '50px',
              textAlign: 'center',
              color: !exp || !act ? theme.warning : match ? theme.success : theme.error,
              fontWeight: 600,
              fontSize: '10px',
            }}>
              {!exp || !act ? '?' : match ? 'OK' : 'DIFF'}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function PreviousVsCurrent({
  previous,
  current,
}: {
  previous: TestRun | null
  current: TestRun
}) {
  if (!previous) {
    return <EmptyMessage text="No previous run to compare. Run the test again to see differences." />
  }

  const maxLen = Math.max(previous.actions.length, current.actions.length)

  return (
    <div>
      {/* Header */}
      <div style={{
        display: 'flex',
        padding: '4px 12px',
        borderBottom: `1px solid ${theme.border}`,
        fontSize: '10px',
        fontWeight: 600,
        color: theme.textDim,
      }}>
        <span style={{ width: '20px' }}>#</span>
        <span style={{ flex: 1 }}>Previous Run</span>
        <span style={{ width: '60px', textAlign: 'right' }}>Time</span>
        <span style={{ flex: 1, paddingLeft: '12px' }}>Current Run</span>
        <span style={{ width: '60px', textAlign: 'right' }}>Time</span>
      </div>

      {Array.from({ length: maxLen }, (_, i) => {
        const prev = previous.actions[i]
        const curr = current.actions[i]
        const sameAction = prev && curr && prev.actionType === curr.actionType
        const timingDiff = prev && curr && prev.durationMs !== undefined && curr.durationMs !== undefined
          ? curr.durationMs - prev.durationMs
          : null

        return (
          <div key={i} style={{
            display: 'flex',
            padding: '3px 12px',
            borderBottom: `1px solid ${theme.border}`,
            fontSize: '11px',
            background: !sameAction && prev && curr ? '#3a1a1a' : 'transparent',
          }}>
            <span style={{ width: '20px', color: theme.textMuted }}>{i + 1}</span>
            <span style={{ flex: 1, color: prev ? theme.textDim : theme.textMuted }}>
              {prev ? prev.description : '—'}
            </span>
            <span style={{ width: '60px', textAlign: 'right', color: theme.textMuted, fontSize: '10px' }}>
              {prev?.durationMs !== undefined ? `${prev.durationMs}ms` : ''}
            </span>
            <span style={{ flex: 1, paddingLeft: '12px', color: curr ? theme.text : theme.textMuted }}>
              {curr ? curr.description : '—'}
            </span>
            <span style={{
              width: '60px',
              textAlign: 'right',
              fontSize: '10px',
              color: timingDiff !== null
                ? Math.abs(timingDiff) > 100 ? theme.warning : theme.textDim
                : theme.textMuted,
            }}>
              {curr?.durationMs !== undefined ? `${curr.durationMs}ms` : ''}
              {timingDiff !== null && Math.abs(timingDiff) > 10 && (
                <span style={{ color: timingDiff > 0 ? theme.error : theme.success }}>
                  {' '}{timingDiff > 0 ? '+' : ''}{timingDiff}
                </span>
              )}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function EmptyMessage({ text }: { text: string }) {
  return (
    <div style={{
      padding: '24px',
      textAlign: 'center',
      color: theme.textMuted,
      fontSize: '12px',
      fontStyle: 'italic',
    }}>
      {text}
    </div>
  )
}
