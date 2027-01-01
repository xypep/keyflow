import { describe, expect, it } from 'vitest'
import type { Macro, MacroAction } from '../store/macroStore'
import { diffSnapshots, getSnapshots, onSnapshotsChanged, saveSnapshot } from './snapshotService'

const act = (id: string, params = {}, more: Partial<MacroAction> = {}): MacroAction => ({ id, type: 'comment', params, ...more })
const macro = (...actions: MacroAction[]): Macro => ({ id: 'm', name: 'M', groupId: 'g', enabled: true, triggers: [], actions, variables: [] })

describe('snapshots', () => {
  it('compares two versions in the order of the newer one', () => {
    const older = macro(act('a'), act('b'), act('c', { text: 'old' }))
    const newer = macro(act('a'), act('c', { text: 'new' }), act('if', {}, { thenActions: [act('d')] }))
    expect(diffSnapshots(older, newer).map((e) => `${e.type} ${(e.after ?? e.before)!.id}`))
      .toEqual(['unchanged a', 'removed b', 'modified c', 'added if', 'added d'])
  })

  it('keeps removed actions at the start and in their order', () => {
    const entries = diffSnapshots(macro(act('a'), act('b'), act('c')), macro(act('c')))
    expect(entries.map((e) => `${e.type} ${(e.after ?? e.before)!.id}`).sort()).toEqual(['removed a', 'removed b', 'unchanged c'])
    expect(entries.map((e) => (e.after ?? e.before)!.id)).toEqual(['a', 'b', 'c'])
  })

  it('saves a version only when something changed, and tells about it', async () => {
    const seen: number[] = []
    const stop = onSnapshotsChanged((_, all) => seen.push(all.length))
    await saveSnapshot(macro(act('a')))
    await saveSnapshot(macro(act('a')))
    await saveSnapshot(macro(act('b')))
    stop()
    expect(seen).toEqual([1, 2])
    expect((await getSnapshots('m'))[0].data.actions[0].id).toBe('b')
  })
})
