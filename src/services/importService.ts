/**
 * Import Service - Handles .keyflow ZIP bundle imports
 *
 * Reads .keyflow files (ZIP archives), extracts macro definitions
 * and dependencies, and imports them into the store.
 */

import JSZip from 'jszip'
import { v4 as uuid } from 'uuid'
import type { Macro, MacroAction } from '../store/macroStore'
import { useMacroStore } from '../store/macroStore'
import type { ExportManifest } from './exportService'

export interface KeyflowImportResult {
  macro: Macro
  dependencies: Macro[]
  manifest: ExportManifest | null
  warnings: string[]
  errors: string[]
}

/**
 * Assign new IDs to a macro and all its actions (deep clone with fresh IDs).
 */
function reIdActions(actions: MacroAction[]): MacroAction[] {
  return actions.map(a => ({
    ...a,
    id: uuid(),
    children: a.children ? reIdActions(a.children) : undefined,
    thenActions: a.thenActions ? reIdActions(a.thenActions) : undefined,
    elseActions: a.elseActions ? reIdActions(a.elseActions) : undefined,
  }))
}

function reIdMacro(macro: Macro): Macro {
  return {
    ...macro,
    id: uuid(),
    triggers: macro.triggers.map(t => ({ ...t, id: uuid() })),
    actions: reIdActions(macro.actions),
  }
}

/**
 * Parse a .keyflow ZIP file and extract its contents.
 */
export async function parseKeyflowFile(file: File | Blob): Promise<KeyflowImportResult> {
  const warnings: string[] = []
  const errors: string[] = []

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    return {
      macro: null as unknown as Macro,
      dependencies: [],
      manifest: null,
      warnings: [],
      errors: ['Invalid .keyflow file — could not read ZIP archive'],
    }
  }

  // Read manifest
  let manifest: ExportManifest | null = null
  const manifestFile = zip.file('manifest.json')
  if (manifestFile) {
    try {
      manifest = JSON.parse(await manifestFile.async('text'))
    } catch {
      warnings.push('Could not parse manifest.json')
    }
  }

  // Read main macro
  const macroFile = zip.file('macro.json')
  if (!macroFile) {
    return {
      macro: null as unknown as Macro,
      dependencies: [],
      manifest,
      warnings,
      errors: ['No macro.json found in .keyflow file'],
    }
  }

  let macro: Macro
  try {
    macro = JSON.parse(await macroFile.async('text'))
  } catch {
    return {
      macro: null as unknown as Macro,
      dependencies: [],
      manifest,
      warnings,
      errors: ['Invalid macro.json — could not parse'],
    }
  }

  // Check for name conflicts
  const existingMacros = useMacroStore.getState().macros
  if (existingMacros.some(m => m.name === macro.name)) {
    warnings.push(`A macro named "${macro.name}" already exists — it will be imported with a new name`)
    macro.name = `${macro.name} (imported)`
  }

  // Assign new IDs
  macro = reIdMacro(macro)

  // Read dependencies
  const dependencies: Macro[] = []
  const depFolder = zip.folder('dependencies')
  if (depFolder) {
    const depFiles = Object.keys(zip.files).filter(f => f.startsWith('dependencies/') && f.endsWith('.json'))
    for (const depPath of depFiles) {
      const depFile = zip.file(depPath)
      if (!depFile) continue
      try {
        let dep: Macro = JSON.parse(await depFile.async('text'))
        // Check name conflict for dependencies too
        if (existingMacros.some(m => m.name === dep.name)) {
          warnings.push(`Dependency "${dep.name}" already exists — skipping`)
          continue
        }
        dep = reIdMacro(dep)
        dependencies.push(dep)
      } catch {
        warnings.push(`Could not parse dependency: ${depPath}`)
      }
    }
  }

  return { macro, dependencies, manifest, warnings, errors }
}

/**
 * Import a parsed .keyflow result into the macro store.
 */
export function importKeyflowResult(result: KeyflowImportResult, groupId?: string): void {
  const store = useMacroStore.getState()
  const targetGroup = groupId || store.groups[0]?.id || 'default'

  // Import dependencies first
  for (const dep of result.dependencies) {
    dep.groupId = targetGroup
    store.addMacro(targetGroup)
    const allMacros = useMacroStore.getState().macros
    const newMacro = allMacros[allMacros.length - 1]
    if (newMacro) {
      store.updateMacro(newMacro.id, {
        name: dep.name,
        actions: dep.actions,
        triggers: dep.triggers,
        variables: dep.variables,
        enabled: dep.enabled,
      })
    }
  }

  // Import main macro
  result.macro.groupId = targetGroup
  store.addMacro(targetGroup)
  const allMacros = useMacroStore.getState().macros
  const newMacro = allMacros[allMacros.length - 1]
  if (newMacro) {
    store.updateMacro(newMacro.id, {
      name: result.macro.name,
      actions: result.macro.actions,
      triggers: result.macro.triggers,
      variables: result.macro.variables,
      enabled: result.macro.enabled,
    })
    store.selectMacro(newMacro.id)
  }
}
