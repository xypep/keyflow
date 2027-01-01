import { useMacroStore, type Macro } from '../store/macroStore'
import { importKFV1Profile } from './importKFV1'
import { importKMMacros } from './importKM'
import { importPAFlow } from './importPA'
import { parseKeyflowFile } from './importService'

export type ImportSource = 'keyflow' | 'km' | 'pa' | 'v1'

export type ImportedMacro = Pick<Macro, 'name' | 'actions' | 'triggers' | 'variables'>

/** What a file contains, before anything is added */
export interface ImportPreview {
  source: ImportSource
  macros: ImportedMacro[]
  /** Author, version and description of a .keyflow file */
  details: [string, string][]
  unsupported: number
  warnings: string[]
  errors: string[]
}

export const SOURCES: Record<ImportSource, { label: string; extensions: string[]; description: string }> = {
  keyflow: { label: 'KeyFlow file', extensions: ['.keyflow'], description: 'A macro that was exported from KeyFlow.' },
  km: { label: 'Keyboard Maestro', extensions: ['.kmmacros', '.xml', '.plist'], description: 'Converts the actions KeyFlow knows and marks the others.' },
  pa: { label: 'Power Automate', extensions: ['.pad', '.robin', '.txt'], description: 'A desktop flow, copied as text into a file.' },
  v1: { label: 'KeyFlow 1', extensions: ['.txt'], description: 'A profile of the old KeyFlow.' },
}

const sourceOf = (name: string, chosen: ImportSource): ImportSource => {
  const has = (source: ImportSource) => SOURCES[source].extensions.some((e) => name.toLowerCase().endsWith(e))
  // .txt belongs to two kinds, so the choice counts where it fits
  return has(chosen) ? chosen : (Object.keys(SOURCES) as ImportSource[]).find(has) ?? chosen
}

/** Read a file. The ending of its name decides if it does not fit what was chosen. */
export async function readImportFile(file: File, chosen: ImportSource): Promise<ImportPreview> {
  const source = sourceOf(file.name, chosen)
  const plain = (name: string, actions: Macro['actions']): ImportedMacro => ({ name, actions, triggers: [], variables: [] })
  if (source === 'keyflow') {
    const { macro, dependencies, manifest, warnings, errors } = await parseKeyflowFile(file)
    const details: [string, string][] = [['Author', manifest?.author ?? ''], ['Version', manifest?.version ?? ''], ['Description', manifest?.description ?? '']]
    return { source, macros: macro ? [macro, ...dependencies] : [], details: details.filter(([, value]) => value), unsupported: 0, warnings, errors }
  }
  const text = await file.text()
  const name = file.name.replace(/\.\w+$/, '')
  if (source === 'km') {
    const { macros, unsupportedCount, errors } = importKMMacros(text)
    return { source, macros: macros.map((m) => plain(m.name, m.actions)), details: [], unsupported: unsupportedCount, warnings: [], errors }
  }
  const result = source === 'pa' ? importPAFlow(text, name) : importKFV1Profile(text, name)
  return {
    source, macros: result.actions.length ? [plain(result.name, result.actions)] : [], details: [],
    unsupported: result.unsupportedCount, warnings: result.warnings, errors: result.errors,
  }
}

/** Add macros, disabled. They go into a new group if none is given. Returns their ids. */
export function addImportedMacros(macros: ImportedMacro[], group: { id: string } | { name: string }): string[] {
  const { addGroup, addMacro, updateMacro } = useMacroStore.getState()
  let groupId: string
  if ('id' in group) groupId = group.id
  else {
    addGroup(group.name)
    groupId = useMacroStore.getState().groups.slice(-1)[0].id
  }
  return macros.map(({ name, actions, triggers, variables }) => {
    addMacro(groupId)
    const { id } = useMacroStore.getState().macros.slice(-1)[0]
    updateMacro(id, { name, actions, triggers, variables: variables ?? [], enabled: false })
    return id
  })
}
