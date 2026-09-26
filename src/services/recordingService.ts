/**
 * Recording Service - IPC bridge to Rust recorder
 *
 * Starts/stops recording and converts raw recorded actions
 * into MacroAction objects for the store.
 */

import { v4 as uuid } from 'uuid'
import type { MacroAction } from '../store/macroStore'

export interface RecordedAction {
  type: string
  params: Record<string, unknown>
}

/**
 * Start recording keyboard and mouse events.
 */
export async function startRecording(): Promise<void> {
  if (!window.keyflow) throw new Error('Engine not available')
  await window.keyflow.engine.call('start_recording')
}

/**
 * Stop recording and return the recorded actions as MacroAction[].
 */
export async function stopRecording(): Promise<MacroAction[]> {
  if (!window.keyflow) throw new Error('Engine not available')
  const result = await window.keyflow.engine.call('stop_recording') as {
    success: boolean
    actions: RecordedAction[]
  }

  if (!result.success || !result.actions) {
    return []
  }

  // Convert RecordedAction[] to MacroAction[]
  return result.actions.map(a => ({
    id: uuid(),
    type: a.type,
    params: a.params || {},
  }))
}
