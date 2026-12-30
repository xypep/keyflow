import { create } from 'zustand'

export interface MacroAction {
  id: string
  type: string
  params: Record<string, unknown>
  children?: MacroAction[]
  thenActions?: MacroAction[]
  elseActions?: MacroAction[]
}

export interface MacroTrigger {
  id: string
  type: 'hotkey' | 'typed_string' | 'app_focus' | 'timer' | 'file_watch' | 'window_watch' | 'clipboard_changed' | 'script' | 'execute_macro' | 'telegram_message'
  enabled: boolean
  config: Record<string, unknown>
}

export interface MacroVariable {
  name: string
  value: string
}

export interface Macro {
  id: string
  name: string
  groupId: string
  enabled: boolean
  triggers: MacroTrigger[]
  actions: MacroAction[]
  variables: MacroVariable[]
  appScope?: AppScope
}

export interface MacroGroup {
  id: string
  name: string
  expanded: boolean
  color?: string
  enabled?: boolean
}

export interface AppScope {
  mode: 'all' | 'specific' | 'except'
  apps: string[]
}

interface MacroStore {
  // Data
  groups: MacroGroup[]
  macros: Macro[]
  selectedMacroId: string | null
  selectedGroupId: string | null
  expandedActionId: string | null
  /** Macros the engine is executing, started by hand or by a trigger */
  runningMacroIds: string[]
  actionStatuses: Record<string, 'pending' | 'running' | 'done' | 'error'>
  copiedAction: MacroAction | null
  undoStack: Macro[][]
  redoStack: Macro[][]

  // Actions
  selectMacro: (id: string | null) => void
  selectGroup: (id: string | null) => void
  addGroup: (name: string) => void
  toggleGroup: (id: string) => void
  renameGroup: (id: string, name: string) => void
  deleteGroup: (id: string) => void
  setGroupColor: (id: string, color: string) => void
  toggleGroupEnabled: (id: string) => void
  addMacro: (groupId: string) => void
  updateMacro: (id: string, updates: Partial<Macro>) => void
  deleteMacro: (id: string) => void
  duplicateMacro: (id: string) => void
  moveMacroToGroup: (macroId: string, groupId: string) => void
  addVariable: (macroId: string, name: string) => void
  updateVariable: (macroId: string, index: number, updates: Partial<MacroVariable>) => void
  deleteVariable: (macroId: string, index: number) => void

  // Action CRUD (deep — works at any nesting level)
  addAction: (macroId: string, action: MacroAction, index?: number) => void
  removeAction: (macroId: string, actionId: string) => void
  updateAction: (macroId: string, actionId: string, params: Record<string, unknown>) => void
  moveAction: (macroId: string, fromIndex: number, toIndex: number) => void
  moveActionDeep: (macroId: string, actionId: string, targetContainerId: string, targetSlot: ActionLocation['slot'], targetIndex: number) => void
  addActionToContainer: (macroId: string, action: MacroAction, containerId: string, slot: ActionLocation['slot'], index: number) => void
  setExpandedAction: (actionId: string | null) => void
  setMacroRunning: (macroId: string, running: boolean) => void
  setActionStatus: (actionId: string, status: 'pending' | 'running' | 'done' | 'error') => void
  clearActionStatuses: () => void
  copyAction: (action: MacroAction) => void
  pasteAction: (macroId: string, index?: number) => void
  duplicateAction: (macroId: string, actionId: string) => void

  // Trigger CRUD
  addTrigger: (macroId: string, trigger: MacroTrigger) => void
  updateTrigger: (macroId: string, triggerId: string, updates: Partial<MacroTrigger>) => void
  removeTrigger: (macroId: string, triggerId: string) => void

  // Undo/Redo
  pushUndo: () => void
  undo: () => void
  redo: () => void

  // Navigation history
  navStack: string[]
  navIndex: number
  navigateBack: () => void
  navigateForward: () => void
  canGoBack: () => boolean
  canGoForward: () => boolean

  // Computed
  selectedMacro: () => Macro | undefined
  macrosInGroup: (groupId: string) => Macro[]
}

let nextId = 1
function genId() {
  return `kf_${Date.now()}_${nextId++}`
}

// ── Deep action tree utilities ──

/** Location of an action in the tree: which container and slot it lives in */
export interface ActionLocation {
  containerId: string  // 'root' for top-level, or parent action's ID
  slot: 'actions' | 'children' | 'thenActions' | 'elseActions'
  index: number
}

/** Find an action by ID anywhere in the tree. Returns [action, location] or null. */
export function findActionDeep(
  actions: MacroAction[],
  actionId: string,
  containerId = 'root',
  slot: ActionLocation['slot'] = 'actions',
): { action: MacroAction; location: ActionLocation } | null {
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i]
    if (a.id === actionId) return { action: a, location: { containerId, slot, index: i } }
    // Search nested
    const nestedSlots: Array<{ key: 'children' | 'thenActions' | 'elseActions'; arr: MacroAction[] | undefined }> = [
      { key: 'children', arr: a.children },
      { key: 'thenActions', arr: a.thenActions },
      { key: 'elseActions', arr: a.elseActions },
    ]
    for (const { key, arr } of nestedSlots) {
      if (arr?.length) {
        const found = findActionDeep(arr, actionId, a.id, key)
        if (found) return found
      }
    }
  }
  return null
}

/** Remove an action by ID from anywhere in the tree. Returns new tree. */
function removeActionFromTree(actions: MacroAction[], actionId: string): MacroAction[] {
  return actions.filter(a => a.id !== actionId).map(a => ({
    ...a,
    children: a.children ? removeActionFromTree(a.children, actionId) : undefined,
    thenActions: a.thenActions ? removeActionFromTree(a.thenActions, actionId) : undefined,
    elseActions: a.elseActions ? removeActionFromTree(a.elseActions, actionId) : undefined,
  }))
}

/** Get a nested slot array from an action */
function getSlotArray(a: MacroAction, slot: ActionLocation['slot']): MacroAction[] {
  if (slot === 'children') return a.children || []
  if (slot === 'thenActions') return a.thenActions || []
  if (slot === 'elseActions') return a.elseActions || []
  return []
}

/** Insert an action into a specific location in the tree. Returns new tree. */
function insertActionInTree(
  actions: MacroAction[],
  action: MacroAction,
  containerId: string,
  slot: ActionLocation['slot'],
  index: number,
): MacroAction[] {
  if (containerId === 'root' && slot === 'actions') {
    const copy = [...actions]
    copy.splice(index, 0, action)
    return copy
  }
  return actions.map(a => {
    if (a.id === containerId) {
      const slotArr = [...getSlotArray(a, slot)]
      slotArr.splice(index, 0, action)
      if (slot === 'children') return { ...a, children: slotArr }
      if (slot === 'thenActions') return { ...a, thenActions: slotArr }
      if (slot === 'elseActions') return { ...a, elseActions: slotArr }
      return a
    }
    return {
      ...a,
      children: a.children ? insertActionInTree(a.children, action, containerId, slot, index) : undefined,
      thenActions: a.thenActions ? insertActionInTree(a.thenActions, action, containerId, slot, index) : undefined,
      elseActions: a.elseActions ? insertActionInTree(a.elseActions, action, containerId, slot, index) : undefined,
    }
  })
}

/** Update a deep action's params anywhere in the tree */
function updateActionInTree(actions: MacroAction[], actionId: string, params: Record<string, unknown>): MacroAction[] {
  return actions.map(a => {
    if (a.id === actionId) return { ...a, params: { ...a.params, ...params } }
    return {
      ...a,
      children: a.children ? updateActionInTree(a.children, actionId, params) : undefined,
      thenActions: a.thenActions ? updateActionInTree(a.thenActions, actionId, params) : undefined,
      elseActions: a.elseActions ? updateActionInTree(a.elseActions, actionId, params) : undefined,
    }
  })
}

// ── Persistence helpers ──
const STORAGE_KEY_MACROS = 'keyflow_macros'
const STORAGE_KEY_GROUPS = 'keyflow_groups'

function loadPersistedState(): { macros: Macro[]; groups: MacroGroup[] } | null {
  try {
    const rawMacros = localStorage.getItem(STORAGE_KEY_MACROS)
    const rawGroups = localStorage.getItem(STORAGE_KEY_GROUPS)
    if (rawMacros && rawGroups) {
      return { macros: JSON.parse(rawMacros), groups: JSON.parse(rawGroups) }
    }
  } catch (e) {
    console.error('[MacroStore] Failed to load persisted state:', e)
  }
  return null
}

/** Save current macros + groups to localStorage */
export function persistMacroState() {
  try {
    const state = useMacroStore.getState()
    localStorage.setItem(STORAGE_KEY_MACROS, JSON.stringify(state.macros))
    localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(state.groups))
  } catch (e) {
    console.error('[MacroStore] Failed to persist state:', e)
  }
}

// Auto-save: debounce writes so we don't thrash localStorage on every keystroke
let _saveTimer: ReturnType<typeof setTimeout> | null = null
function debouncedPersist() {
  if (_saveTimer) clearTimeout(_saveTimer)
  _saveTimer = setTimeout(persistMacroState, 2000)
}

// Load persisted data if available
const _persisted = loadPersistedState()

export const useMacroStore = create<MacroStore>((set, get) => ({
  groups: _persisted?.groups ?? [
    { id: 'default', name: 'Default', expanded: true },
  ],
  macros: _persisted?.macros ?? [
    {
      id: 'demo-1',
      name: 'Hello World',
      groupId: 'default',
      enabled: true,
      triggers: [
        {
          id: 'trig-1',
          type: 'hotkey',
          enabled: true,
          config: { key: 'H', modifiers: ['ctrl', 'shift'] },
        },
      ],
      actions: [
        { id: 'act-1', type: 'set_clipboard_text', params: { text: 'Hello from KeyFlow!' } },
        { id: 'act-2', type: 'pause', params: { duration: 500 } },
        { id: 'act-3', type: 'paste', params: {} },
      ],
      variables: [
        { name: 'greeting', value: 'Hello!' },
      ],
    },
    {
      id: 'demo-2',
      name: 'Control Flow Demo',
      groupId: 'default',
      enabled: true,
      triggers: [],
      actions: [
        { id: 'cf-1', type: 'comment', params: { text: 'This macro demonstrates control flow actions' } },
        {
          id: 'cf-2', type: 'if_then_else',
          params: { condition: { type: 'clipboard_contains', value: 'test' } },
          thenActions: [
            { id: 'cf-2a', type: 'set_clipboard_text', params: { text: 'Clipboard contained "test"!' } },
          ],
          elseActions: [
            { id: 'cf-2b', type: 'set_clipboard_text', params: { text: 'Clipboard did NOT contain "test"' } },
          ],
        },
        {
          id: 'cf-3', type: 'repeat',
          params: { count: 3, variable: 'i' },
          children: [
            { id: 'cf-3a', type: 'pause', params: { duration: 200 } },
          ],
        },
      ],
      variables: [
        { name: 'i', value: '0' },
      ],
    },
  ],
  selectedMacroId: 'demo-1',
  selectedGroupId: 'default',
  expandedActionId: null,
  runningMacroIds: [],
  actionStatuses: {},
  copiedAction: null,
  undoStack: [],
  redoStack: [],
  navStack: ['demo-1'],
  navIndex: 0,

  selectMacro: (id) => set((state) => {
    if (id && id !== state.selectedMacroId) {
      // Push to nav stack, truncating any forward history
      const newStack = [...state.navStack.slice(0, state.navIndex + 1), id].slice(-50)
      return { selectedMacroId: id, expandedActionId: null, navStack: newStack, navIndex: newStack.length - 1 }
    }
    return { selectedMacroId: id, expandedActionId: null }
  }),
  selectGroup: (id) => set({ selectedGroupId: id }),

  addGroup: (name) => set((state) => ({
    groups: [...state.groups, { id: genId(), name, expanded: true }],
  })),

  toggleGroup: (id) => set((state) => ({
    groups: state.groups.map((g) =>
      g.id === id ? { ...g, expanded: !g.expanded } : g
    ),
  })),

  renameGroup: (id, name) => set((state) => ({
    groups: state.groups.map((g) =>
      g.id === id ? { ...g, name } : g
    ),
  })),

  setGroupColor: (id, color) => set((state) => ({
    groups: state.groups.map((g) =>
      g.id === id ? { ...g, color } : g
    ),
  })),

  toggleGroupEnabled: (id) => set((state) => ({
    groups: state.groups.map((g) =>
      g.id === id ? { ...g, enabled: g.enabled === false ? true : false } : g
    ),
  })),

  deleteGroup: (id) => set((state) => ({
    groups: state.groups.filter((g) => g.id !== id),
    macros: state.macros.filter((m) => m.groupId !== id),
    selectedMacroId: state.macros.some((m) => m.groupId === id && m.id === state.selectedMacroId)
      ? null : state.selectedMacroId,
  })),

  addMacro: (groupId) => {
    const id = genId()
    set((state) => ({
      macros: [...state.macros, {
        id,
        name: 'New Macro',
        groupId,
        enabled: true,
        triggers: [],
        actions: [],
        variables: [],
      }],
      selectedMacroId: id,
    }))
  },

  updateMacro: (id, updates) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === id ? { ...m, ...updates } : m
    ),
  })),

  deleteMacro: (id) => set((state) => ({
    macros: state.macros.filter((m) => m.id !== id),
    selectedMacroId: state.selectedMacroId === id ? null : state.selectedMacroId,
  })),

  duplicateMacro: (id) => {
    const state = get()
    const macro = state.macros.find((m) => m.id === id)
    if (!macro) return
    const newId = genId()
    set({
      macros: [...state.macros, {
        ...JSON.parse(JSON.stringify(macro)),
        id: newId,
        name: `${macro.name} (Copy)`,
      }],
      selectedMacroId: newId,
    })
  },

  moveMacroToGroup: (macroId, groupId) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId ? { ...m, groupId } : m
    ),
  })),

  addVariable: (macroId, name) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, variables: [...m.variables, { name, value: '' }] }
        : m
    ),
  })),

  updateVariable: (macroId, index, updates) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? {
            ...m,
            variables: m.variables.map((v, i) =>
              i === index ? { ...v, ...updates } : v
            ),
          }
        : m
    ),
  })),

  deleteVariable: (macroId, index) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, variables: m.variables.filter((_, i) => i !== index) }
        : m
    ),
  })),

  addAction: (macroId, action, index) => { get().pushUndo(); set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? {
            ...m,
            actions: index !== undefined
              ? [...m.actions.slice(0, index), action, ...m.actions.slice(index)]
              : [...m.actions, action],
          }
        : m
    ),
  }))},

  removeAction: (macroId, actionId) => { get().pushUndo(); set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, actions: removeActionFromTree(m.actions, actionId) }
        : m
    ),
    expandedActionId: state.expandedActionId === actionId ? null : state.expandedActionId,
  }))},

  updateAction: (macroId, actionId, params) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, actions: updateActionInTree(m.actions, actionId, params) }
        : m
    ),
  })),

  moveAction: (macroId, fromIndex, toIndex) => { get().pushUndo(); set((state) => ({
    macros: state.macros.map((m) => {
      if (m.id !== macroId) return m
      const actions = [...m.actions]
      const [moved] = actions.splice(fromIndex, 1)
      actions.splice(toIndex, 0, moved)
      return { ...m, actions }
    }),
  }))},

  moveActionDeep: (macroId, actionId, targetContainerId, targetSlot, targetIndex) => {
    get().pushUndo()
    set((state) => ({
      macros: state.macros.map((m) => {
        if (m.id !== macroId) return m
        // Find and remove the action from its current location
        const found = findActionDeep(m.actions, actionId)
        if (!found) return m
        const withoutAction = removeActionFromTree(m.actions, actionId)
        // Insert at the new location
        return { ...m, actions: insertActionInTree(withoutAction, found.action, targetContainerId, targetSlot, targetIndex) }
      }),
    }))
  },

  addActionToContainer: (macroId, action, containerId, slot, index) => {
    get().pushUndo()
    set((state) => ({
      macros: state.macros.map((m) =>
        m.id === macroId
          ? { ...m, actions: insertActionInTree(m.actions, action, containerId, slot, index) }
          : m
      ),
    }))
  },

  setExpandedAction: (actionId) => set({ expandedActionId: actionId }),

  setMacroRunning: (macroId, running) => set((state) => {
    const others = state.runningMacroIds.filter((id) => id !== macroId)
    return { runningMacroIds: running ? [...others, macroId] : others }
  }),

  setActionStatus: (actionId, status) => set((state) => ({
    actionStatuses: { ...state.actionStatuses, [actionId]: status },
  })),

  clearActionStatuses: () => set({ actionStatuses: {} }),

  copyAction: (action) => set({ copiedAction: JSON.parse(JSON.stringify(action)) }),

  pasteAction: (macroId, index) => {
    const state = get()
    if (!state.copiedAction) return
    const clone = JSON.parse(JSON.stringify(state.copiedAction))
    // Give new IDs to the clone and all nested children
    const reId = (a: MacroAction): MacroAction => ({
      ...a,
      id: genId(),
      children: a.children?.map(reId),
      thenActions: a.thenActions?.map(reId),
      elseActions: a.elseActions?.map(reId),
    })
    const newAction = reId(clone)
    get().addAction(macroId, newAction, index)
  },

  duplicateAction: (macroId, actionId) => {
    const state = get()
    const macro = state.macros.find((m) => m.id === macroId)
    if (!macro) return
    const idx = macro.actions.findIndex((a) => a.id === actionId)
    if (idx === -1) return
    const clone = JSON.parse(JSON.stringify(macro.actions[idx]))
    const reId = (a: MacroAction): MacroAction => ({
      ...a,
      id: genId(),
      children: a.children?.map(reId),
      thenActions: a.thenActions?.map(reId),
      elseActions: a.elseActions?.map(reId),
    })
    get().addAction(macroId, reId(clone), idx + 1)
  },

  addTrigger: (macroId, trigger) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, triggers: [...m.triggers, trigger] }
        : m
    ),
  })),

  updateTrigger: (macroId, triggerId, updates) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? {
            ...m,
            triggers: m.triggers.map((t) =>
              t.id === triggerId ? { ...t, ...updates } : t
            ),
          }
        : m
    ),
  })),

  removeTrigger: (macroId, triggerId) => set((state) => ({
    macros: state.macros.map((m) =>
      m.id === macroId
        ? { ...m, triggers: m.triggers.filter((t) => t.id !== triggerId) }
        : m
    ),
  })),

  pushUndo: () => {
    const state = get()
    const snapshot = JSON.parse(JSON.stringify(state.macros))
    set((s) => ({
      undoStack: [...s.undoStack.slice(-49), snapshot],
      redoStack: [],
    }))
  },

  undo: () => {
    const state = get()
    if (state.undoStack.length === 0) return
    const prev = state.undoStack[state.undoStack.length - 1]
    const currentSnapshot = JSON.parse(JSON.stringify(state.macros))
    set({
      macros: prev,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, currentSnapshot],
    })
  },

  redo: () => {
    const state = get()
    if (state.redoStack.length === 0) return
    const next = state.redoStack[state.redoStack.length - 1]
    const currentSnapshot = JSON.parse(JSON.stringify(state.macros))
    set({
      macros: next,
      undoStack: [...state.undoStack, currentSnapshot],
      redoStack: state.redoStack.slice(0, -1),
    })
  },

  navigateBack: () => {
    const state = get()
    if (state.navIndex <= 0) return
    const newIndex = state.navIndex - 1
    set({ selectedMacroId: state.navStack[newIndex], expandedActionId: null, navIndex: newIndex })
  },

  navigateForward: () => {
    const state = get()
    if (state.navIndex >= state.navStack.length - 1) return
    const newIndex = state.navIndex + 1
    set({ selectedMacroId: state.navStack[newIndex], expandedActionId: null, navIndex: newIndex })
  },

  canGoBack: () => get().navIndex > 0,
  canGoForward: () => get().navIndex < get().navStack.length - 1,

  selectedMacro: () => {
    const state = get()
    return state.macros.find((m) => m.id === state.selectedMacroId)
  },

  macrosInGroup: (groupId) => {
    return get().macros.filter((m) => m.groupId === groupId)
  },
}))

// Subscribe to store changes and auto-save with debounce
useMacroStore.subscribe((state, prevState) => {
  if (state.macros !== prevState.macros || state.groups !== prevState.groups) {
    debouncedPersist()
  }
})
