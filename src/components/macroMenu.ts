import { deleteMacroAfterAsking, openMacro, startTest, toggleRun } from '../services/runtime'
import { useMacroStore, type Macro } from '../store/macroStore'
import { useUiStore } from '../store/uiStore'
import { textDialog, type MenuItem } from './ui'

/** What can be done with a macro in a list */
export function macroMenu(macro: Macro, exportMacro: (macro: Macro) => void): MenuItem[] {
  const { updateMacro, duplicateMacro, moveMacroToGroup, groups, runningMacroIds } = useMacroStore.getState()
  const running = runningMacroIds.includes(macro.id)
  const otherGroups = groups.filter((g) => g.id !== macro.groupId)
  const rename = async () => {
    const name = await textDialog({ title: 'Rename macro', label: 'Name', value: macro.name, confirmLabel: 'Rename' })
    if (name) updateMacro(macro.id, { name })
  }
  return [
    { label: 'Open editor', icon: 'pencil', onSelect: () => openMacro(macro.id) },
    { label: running ? 'Stop' : 'Run now', icon: running ? 'stop' : 'play', onSelect: () => void toggleRun(macro) },
    { label: 'Test', icon: 'flask', onSelect: () => { useUiStore.getState().go('test'); void startTest(macro) } },
    { separator: true },
    { label: macro.enabled ? 'Disable' : 'Enable', icon: 'power', onSelect: () => updateMacro(macro.id, { enabled: !macro.enabled }) },
    { label: macro.pinned ? 'Unpin' : 'Pin', icon: 'pin', onSelect: () => updateMacro(macro.id, { pinned: !macro.pinned }) },
    { label: 'Rename…', icon: 'type', onSelect: () => void rename() },
    { label: 'Duplicate', icon: 'copy', onSelect: () => duplicateMacro(macro.id) },
    { label: 'Export…', icon: 'download', onSelect: () => exportMacro(macro) },
    ...(otherGroups.length ? [{ heading: 'Move to' }, ...otherGroups.map((g) => ({ label: g.name, icon: 'folder' as const, onSelect: () => moveMacroToGroup(macro.id, g.id) }))] : []),
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, onSelect: () => void deleteMacroAfterAsking(macro) },
  ]
}

