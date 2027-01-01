import { confirmDialog, toast } from '../components/ui/overlays'
import { describeAction, flattenActions } from '../models/actionInfo'
import { useAgentStore, type AgentMetrics } from '../store/agentStore'
import { useDebugStore } from '../store/debugStore'
import { persistMacroState, useMacroStore, type Macro, type MacroAction } from '../store/macroStore'
import { useSettingsStore } from '../store/settingsStore'
import { useTestStore, type ExpectedAction, type TestAction } from '../store/testStore'
import { useUiStore } from '../store/uiStore'
import { setupMacroManagement } from './macroManagement'
import { buildMacroPayload, cancelMacro, runMacro } from './macroRunner'
import { saveSnapshot } from './snapshotService'
import { saveUnsaved } from './storage'
import { setupTriggerListener, startTriggerSync } from './triggerSync'

/** What the pages share: starting macros, and everything that goes on without a page. */

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))

const isRunning = (macroId: string) => useMacroStore.getState().runningMacroIds.includes(macroId)

/** Start the macro, or stop it if it is running. */
export async function toggleRun(macro: Macro) {
  if (isRunning(macro.id)) return cancelMacro(macro.id)
  if (macro.actions.length === 0) {
    return toast(`“${macro.name}” has no actions yet`, {
      type: 'warning', action: { label: 'Edit', onClick: () => openMacro(macro.id) },
    })
  }
  const { setActionStatus, clearActionStatuses } = useMacroStore.getState()
  clearActionStatuses()
  const result = await runMacro(macro, 'manual', (event, data) => {
    const id = data.action_id as string
    if (event === 'action_started') setActionStatus(id, 'running')
    else if (event === 'action_completed') setActionStatus(id, data.cancelled ? 'pending' : 'done')
    else if (event === 'action_error') setActionStatus(id, 'error')
  })
  if (result.status === 'error') toast(`“${macro.name}” failed`, { type: 'error', description: result.error })
}

export async function startDebug(macro: Macro) {
  useMacroStore.getState().clearActionStatuses()
  const debug = useDebugStore.getState()
  debug.startDebug(macro.id)
  try {
    await window.keyflow.engine.call('debug_macro', { macro: buildMacroPayload(macro) })
  } catch (err) {
    debug.stopDebug()
    toast('The debugger did not start', { type: 'error', description: messageOf(err) })
  }
}

/** What a test should do: all actions in their order */
export const expectedActions = (actions: MacroAction[]): ExpectedAction[] =>
  flattenActions(actions).map((a) => ({
    id: a.id, type: a.type, description: describeAction(a), nested: !actions.includes(a),
  }))

export async function startTest(macro: Macro) {
  const { mode, startTest: begin, finishTest } = useTestStore.getState()
  begin(macro.id, macro.name, mode, expectedActions(macro.actions))
  try {
    await window.keyflow.engine.call('test_macro', { macro: buildMacroPayload(macro), mode })
  } catch (err) {
    finishTest(false, 0, messageOf(err))
  }
}

export function openMacro(id: string, tab: 'properties' | 'triggers' | 'variables' | 'history' = 'properties') {
  useMacroStore.getState().selectMacro(id)
  useUiStore.getState().go('editor', { editorTab: tab })
}

export function newMacro(groupId?: string) {
  const { groups, addGroup, addMacro } = useMacroStore.getState()
  if (groups.length === 0) addGroup('Default')
  addMacro(groupId ?? useMacroStore.getState().groups[0].id)
  openMacro(useMacroStore.getState().selectedMacroId!)
}

export async function deleteMacroAfterAsking(macro: Macro) {
  const ok = await confirmDialog({
    title: `Delete “${macro.name}”?`, description: 'Its actions, triggers and variables are deleted with it.', confirmLabel: 'Delete', danger: true,
  })
  if (!ok) return
  const { page, go } = useUiStore.getState()
  if (page === 'editor' && useMacroStore.getState().selectedMacroId === macro.id) go('macros')
  useMacroStore.getState().deleteMacro(macro.id)
}

type EventData = Record<string, unknown>

function onDebugEvent(event: string, d: EventData) {
  const debug = useDebugStore.getState()
  const { setActionStatus } = useMacroStore.getState()
  const id = d.action_id as string
  const variables = (d.variables || {}) as Record<string, string>
  if (event === 'debug_paused') {
    debug.setPaused(id, d.action_type as string, variables)
    setActionStatus(id, 'running')
  } else if (event === 'debug_action_completed') {
    debug.setActionCompleted(id, variables)
    setActionStatus(id, 'done')
  } else if (event === 'debug_action_error') {
    debug.setActionError(id, d.error as string, variables)
    setActionStatus(id, 'error')
  } else if (event === 'debug_finished') {
    if (debug.errorMessage) toast('The macro failed while debugging', { type: 'error', description: debug.errorMessage })
    debug.setFinished(variables)
  }
}

function onTestEvent(event: string, d: EventData) {
  const test = useTestStore.getState()
  if (event === 'test_action') {
    test.addAction({
      index: d.index as number,
      actionId: d.action_id as string,
      actionType: d.action_type as string,
      description: d.description as string,
      timestampMs: d.timestamp_ms as number,
      status: 'pending',
    })
  } else if (event === 'test_action_result') {
    test.updateAction(d.index as number, {
      status: d.status as TestAction['status'],
      durationMs: d.duration_ms as number,
      error: d.error as string | undefined,
    })
  } else if (event === 'test_finished') {
    test.finishTest(d.success as boolean, d.total_ms as number, d.error as string | undefined)
  }
}

/** Keep a version of the macro two seconds after its actions were changed. */
function startAutoSnapshots(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const save = () => {
    clearTimeout(timer)
    const macro = useMacroStore.getState().selectedMacro()
    if (!macro || useUiStore.getState().page !== 'editor') return
    timer = setTimeout(() => {
      saveSnapshot(macro).catch((err) => console.error('[Snapshots] Saving failed:', err))
    }, 2000)
  }
  const actionsOf = (s: ReturnType<typeof useMacroStore.getState>) => s.macros.find((m) => m.id === s.selectedMacroId)?.actions
  const stops = [
    useMacroStore.subscribe((state, previous) => { if (actionsOf(state) !== actionsOf(previous)) save() }),
    useUiStore.subscribe((state, previous) => { if (state.page !== previous.page && state.page === 'editor') save() }),
  ]
  return () => { clearTimeout(timer); stops.forEach((stop) => stop()) }
}

/** The app has to know what the window buttons do. */
function startTraySync(): () => void {
  const send = ({ closeToTray, minimizeToTray }: ReturnType<typeof useSettingsStore.getState>) =>
    void window.keyflow.window.setTrayBehaviour(closeToTray, minimizeToTray)
      .catch((err) => console.error('[Settings] The tray settings could not be applied:', err))
  send(useSettingsStore.getState())
  return useSettingsStore.subscribe((state, previous) => {
    if (state.closeToTray !== previous.closeToTray || state.minimizeToTray !== previous.minimizeToTray) send(state)
  })
}

/** Show the preview of a file that was opened in Windows. */
async function showOpenedFile() {
  try {
    const openedFile = await window.keyflow.app.takeOpenedFile()
    if (!openedFile) return
    useUiStore.setState({ openedFile })
    // The start animation goes on to the preview by itself
    if (useUiStore.getState().page !== 'loading') useUiStore.getState().go('import')
  } catch (err) {
    console.error('[App] The opened file is unknown:', err)
  }
}

function onAgentEvent(event: string, d: EventData) {
  const agent = useAgentStore.getState()
  if (event === 'agent:metrics') agent.updateMetrics(d as unknown as AgentMetrics)
  else if (event === 'agent:error') agent.setError(d.error as string)
  else if (event === 'agent:status' && (d.status === 'stopped' || d.status === 'finished')) agent.setStatus('stopped')
}

/** Connect the stores with the engine. Returns a stop function. */
export function startRuntime(): () => void {
  const { engine, app } = window.keyflow
  const stops = [
    startTriggerSync(),
    setupTriggerListener(),
    setupMacroManagement(),
    startAutoSnapshots(),
    startTraySync(),
    engine.onEvent((event, data) => {
      if (event.startsWith('debug_')) onDebugEvent(event, (data ?? {}) as EventData)
      else if (event.startsWith('test_')) onTestEvent(event, (data ?? {}) as EventData)
      else if (event.startsWith('agent:')) onAgentEvent(event, (data ?? {}) as EventData)
    }),
    app.onFileOpened(() => void showOpenedFile()),
    // Quit in the tray menu
    app.onSaveBeforeQuit(async () => {
      persistMacroState()
      await saveUnsaved()
      await app.readyToQuit()
    }),
  ]
  // KeyFlow itself may have been started with a file
  void showOpenedFile()
  return () => stops.forEach((stop) => stop())
}

/** Ask the engine for its first answer. */
export async function connectEngine(): Promise<void> {
  try {
    const { hotkey } = await window.keyflow.engine.call('emergency_key') as { hotkey: string }
    useUiStore.setState({ engine: 'connected', emergencyKey: hotkey })
  } catch (err) {
    console.error('[App] The engine does not answer:', err)
    useUiStore.setState({ engine: 'offline' })
  }
}
