/**
 * Export Service - Creates .keyflow ZIP bundles
 *
 * A .keyflow file is a ZIP containing:
 * - macro.json - the macro definition
 * - dependencies/ - the macros it starts
 * - manifest.json - metadata (version, author, created date, description)
 */

import JSZip from 'jszip'
import type { Macro, MacroAction } from '../store/macroStore'
import { useMacroStore } from '../store/macroStore'

export interface ExportManifest {
  version: string
  keyflowVersion: string
  author: string
  createdAt: string
  description: string
  macroName: string
  actionCount: number
  dependencyCount: number
}

export interface ExportOptions {
  macro: Macro
  includeDependencies: boolean
  author: string
  description: string
  version: string
}

/**
 * Find all macros that it starts, also through others.
 */
function findDependencies(macro: Macro, allMacros: Macro[], visited = new Set<string>()): Macro[] {
  const deps: Macro[] = []
  visited.add(macro.id)

  const scanActions = (actions: MacroAction[]) => {
    for (const action of actions) {
      if (action.type === 'trigger_macro_by_name' || action.type === 'execute_macro') {
        const macroName = (action.params.macroName as string) || ''
        const dep = allMacros.find(m => m.name === macroName && !visited.has(m.id))
        if (dep) {
          visited.add(dep.id)
          deps.push(dep)
          // Recursively find nested dependencies
          deps.push(...findDependencies(dep, allMacros, visited))
        }
      }
      // Scan nested actions
      if (action.children) scanActions(action.children)
      if (action.thenActions) scanActions(action.thenActions)
      if (action.elseActions) scanActions(action.elseActions)
    }
  }

  scanActions(macro.actions)
  return deps
}

/** How many other macros it starts, also through others */
export const countDependencies = (macro: Macro, allMacros: Macro[]): number => findDependencies(macro, allMacros).length

function countActions(actions: MacroAction[]): number {
  let count = 0
  for (const action of actions) {
    count++
    if (action.children) count += countActions(action.children)
    if (action.thenActions) count += countActions(action.thenActions)
    if (action.elseActions) count += countActions(action.elseActions)
  }
  return count
}

/**
 * Create a .keyflow ZIP bundle from a macro.
 */
export async function exportMacro(options: ExportOptions): Promise<Blob> {
  const { macro, includeDependencies, author, description, version } = options
  const zip = new JSZip()

  // Add main macro
  zip.file('macro.json', JSON.stringify(macro, null, 2))

  // Add dependencies
  const deps: Macro[] = []
  if (includeDependencies) {
    const allMacros = useMacroStore.getState().macros
    const found = findDependencies(macro, allMacros)
    for (const dep of found) {
      deps.push(dep)
      zip.file(`dependencies/${dep.id}.json`, JSON.stringify(dep, null, 2))
    }
  }

  // Add manifest
  const manifest: ExportManifest = {
    version,
    keyflowVersion: '0.1.0',
    author,
    createdAt: new Date().toISOString(),
    description,
    macroName: macro.name,
    actionCount: countActions(macro.actions),
    dependencyCount: deps.length,
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))

  return zip.generateAsync({ type: 'blob' })
}

/**
 * Trigger a browser download of the exported .keyflow file.
 */
export async function downloadExport(options: ExportOptions): Promise<void> {
  const blob = await exportMacro(options)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${options.macro.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.keyflow`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
