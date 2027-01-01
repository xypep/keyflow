import { saveUnsaved } from '../../services/storage'
import { useStorageStatusStore } from '../../store/storageStatusStore'
import { Button, Icon } from '../ui'

/** Tells the user when macros or settings could not be loaded or saved. */
export function StorageNotice() {
  const { loadErrors, saveErrors, setLoadErrors } = useStorageStatusStore()
  const unsaved = Object.values(saveErrors)
  if (loadErrors.length === 0 && unsaved.length === 0) return null
  return (
    <div role="alert" className="storage-notice">
      <Icon name="alert-triangle" />
      <div className="grow">
        {unsaved.length > 0 && <strong>Your latest changes are not saved.</strong>}
        {[...unsaved, ...loadErrors].map((error) => <div key={error}>{error}</div>)}
      </div>
      {unsaved.length > 0 && <Button size="sm" onClick={() => void saveUnsaved()}>Try again</Button>}
      {loadErrors.length > 0 && <Button size="sm" onClick={() => setLoadErrors([])}>Dismiss</Button>}
    </div>
  )
}
