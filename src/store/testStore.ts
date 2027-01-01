/**
 * Test Store - In-memory state for test sessions
 *
 * NOT persisted to disk. Only visible in the Test Window until it's closed.
 */

import { create } from 'zustand'

export interface TestAction {
  index: number
  actionId: string
  actionType: string
  description: string
  timestampMs: number
  status: 'pending' | 'success' | 'error' | 'cancelled'
  durationMs?: number
  error?: string
}

export interface ExpectedAction {
  id: string
  type: string
  description: string
  /** Inside of another action */
  nested: boolean
}

export interface TestRun {
  macroId: string
  macroName: string
  mode: 'sandbox' | 'live'
  actions: TestAction[]
  startTime: number
  totalMs?: number
  success?: boolean
  error?: string
  finished: boolean
}

interface TestStore {
  // Current test
  active: boolean
  mode: 'sandbox' | 'live'
  currentRun: TestRun | null
  previousRun: TestRun | null

  // Expected actions (from macro definition)
  expectedActions: ExpectedAction[]

  // Actions
  setMode: (mode: 'sandbox' | 'live') => void
  startTest: (macroId: string, macroName: string, mode: 'sandbox' | 'live', expected: ExpectedAction[]) => void
  addAction: (action: TestAction) => void
  updateAction: (index: number, updates: Partial<TestAction>) => void
  finishTest: (success: boolean, totalMs: number, error?: string) => void
  closeTest: () => void
}

export const useTestStore = create<TestStore>((set, get) => ({
  active: false,
  mode: 'sandbox',
  currentRun: null,
  previousRun: null,
  expectedActions: [],

  setMode: (mode) => set({ mode }),

  startTest: (macroId, macroName, mode, expected) => set((state) => ({
    active: true,
    mode,
    previousRun: state.currentRun?.finished ? state.currentRun : state.previousRun,
    currentRun: {
      macroId,
      macroName,
      mode,
      actions: [],
      startTime: Date.now(),
      finished: false,
    },
    expectedActions: expected,
  })),

  addAction: (action) => set((state) => {
    if (!state.currentRun) return state
    return {
      currentRun: {
        ...state.currentRun,
        actions: [...state.currentRun.actions, action],
      },
    }
  }),

  updateAction: (index, updates) => set((state) => {
    if (!state.currentRun) return state
    return {
      currentRun: {
        ...state.currentRun,
        actions: state.currentRun.actions.map(a =>
          a.index === index ? { ...a, ...updates } : a
        ),
      },
    }
  }),

  finishTest: (success, totalMs, error) => set((state) => {
    if (!state.currentRun) return state
    return {
      currentRun: {
        ...state.currentRun,
        success,
        totalMs,
        error,
        finished: true,
      },
    }
  }),

  closeTest: () => set({ active: false, currentRun: null, expectedActions: [] }),
}))
