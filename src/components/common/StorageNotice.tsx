import { theme } from '../../styles/theme'
import { saveUnsaved } from '../../services/storage'
import { useStorageStatusStore } from '../../store/storageStatusStore'

/** Tells the user when macros or settings could not be loaded or saved. */
export function StorageNotice() {
  const { loadErrors, saveErrors, setLoadErrors } = useStorageStatusStore()
  const unsaved = Object.values(saveErrors)
  if (loadErrors.length === 0 && unsaved.length === 0) return null

  return (
    <div role="alert" style={noticeStyle}>
      <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        {unsaved.length > 0 && <strong>Your latest changes are not saved. </strong>}
        {[...unsaved, ...loadErrors].map((error) => <div key={error}>{error}</div>)}
      </div>
      {unsaved.length > 0 && <button style={buttonStyle} onClick={() => void saveUnsaved()}>Try again</button>}
      {loadErrors.length > 0 && <button style={buttonStyle} onClick={() => setLoadErrors([])}>Dismiss</button>}
    </div>
  )
}

const noticeStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  padding: '8px 12px',
  fontSize: '12px',
  color: '#fff',
  background: theme.error,
  flexShrink: 0,
}

const buttonStyle: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: '12px',
  color: theme.text,
  background: theme.bgInput,
  border: 'none',
  borderRadius: theme.radius,
  cursor: 'pointer',
  flexShrink: 0,
}
