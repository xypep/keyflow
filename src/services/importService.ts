/**
 * Import Service - Handles .keyflow ZIP bundle imports
 *
 * Reads .keyflow files (ZIP archives), extracts macro definitions
 * and dependencies, and imports them into the store.
 */

import JSZip from 'jszip'
import { v4 as uuid } from 'uuid'
import { TRIGGERS } from '../models/triggerInfo'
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

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The actions of a file with new ids. Files come from others, so nothing is taken for granted. */
function readActions(value: unknown): MacroAction[] {
  if (!Array.isArray(value)) throw new Error('has a damaged list of actions')
  return value.map((a) => {
    if (!isObject(a) || typeof a.type !== 'string') throw new Error('contains a damaged action')
    const inner = (key: 'children' | 'thenActions' | 'elseActions') => (a[key] ? { [key]: readActions(a[key]) } : {})
    return { id: uuid(), type: a.type, params: isObject(a.params) ? a.params : {}, ...inner('children'), ...inner('thenActions'), ...inner('elseActions') }
  })
}

function readMacro(json: string): Macro {
  const value: unknown = JSON.parse(json)
  if (!isObject(value) || typeof value.name !== 'string') throw new Error('is not a macro')
  const list = (key: string) => (Array.isArray(value[key]) ? value[key].filter(isObject) : [])
  return {
    ...value,
    id: uuid(),
    name: value.name,
    actions: readActions(value.actions),
    triggers: list('triggers')
      .filter((t) => typeof t.type === 'string' && Object.hasOwn(TRIGGERS, t.type))
      .map((t) => ({ ...t, id: uuid(), enabled: t.enabled !== false, config: isObject(t.config) ? t.config : {} })),
    variables: list('variables').filter((v) => typeof v.name === 'string'),
  } as unknown as Macro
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
    macro = readMacro(await macroFile.async('text'))
  } catch (err) {
    return {
      macro: null as unknown as Macro,
      dependencies: [],
      manifest,
      warnings,
      errors: [err instanceof SyntaxError ? 'macro.json is damaged' : `The file ${(err as Error).message}`],
    }
  }

  // Check for name conflicts
  const existingMacros = useMacroStore.getState().macros
  if (existingMacros.some(m => m.name === macro.name)) {
    warnings.push(`A macro named "${macro.name}" already exists — it will be imported with a new name`)
    macro.name = `${macro.name} (imported)`
  }

  // Read dependencies
  const dependencies: Macro[] = []
  const depFolder = zip.folder('dependencies')
  if (depFolder) {
    const depFiles = Object.keys(zip.files).filter(f => f.startsWith('dependencies/') && f.endsWith('.json'))
    for (const depPath of depFiles) {
      const depFile = zip.file(depPath)
      if (!depFile) continue
      try {
        const dep = readMacro(await depFile.async('text'))
        // Check name conflict for dependencies too
        if (existingMacros.some(m => m.name === dep.name)) {
          warnings.push(`Dependency "${dep.name}" already exists — skipping`)
          continue
        }
        dependencies.push(dep)
      } catch {
        warnings.push(`Could not parse dependency: ${depPath}`)
      }
    }
  }

  return { macro, dependencies, manifest, warnings, errors }
}

