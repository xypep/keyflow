import { useEffect, useState } from 'react'
import { getSnapshots, onSnapshotsChanged, type Snapshot } from '../services/snapshotService'

/** The saved versions of a macro, the newest first */
export function useSnapshots(macroId: string): Snapshot[] {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  useEffect(() => {
    let current = true
    setSnapshots([])
    getSnapshots(macroId)
      .then((all) => { if (current) setSnapshots(all) })
      .catch((err) => console.error('[Snapshots] Loading failed:', err))
    const unsubscribe = onSnapshotsChanged((id, all) => { if (id === macroId) { current = false; setSnapshots(all) } })
    return () => { current = false; unsubscribe() }
  }, [macroId])
  return snapshots
}
