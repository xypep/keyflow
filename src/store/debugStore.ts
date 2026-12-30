import { create } from 'zustand';

export interface DebugState {
  active: boolean;
  macroId: string | null;
  currentActionId: string | null;
  currentActionType: string | null;
  variables: Record<string, string>;
  completedActions: string[];
  errorActionId: string | null;
  errorMessage: string | null;
}

interface DebugStore extends DebugState {
  startDebug: (macroId: string) => void;
  stopDebug: () => void;
  setPaused: (actionId: string, actionType: string, variables: Record<string, string>) => void;
  setActionCompleted: (actionId: string, variables: Record<string, string>) => void;
  setActionError: (actionId: string, error: string, variables: Record<string, string>) => void;
  setFinished: (variables: Record<string, string>) => void;
  step: () => Promise<void>;
  continueExecution: () => Promise<void>;
  stopExecution: () => Promise<void>;
}

export const useDebugStore = create<DebugStore>((set, get) => ({
  active: false,
  macroId: null,
  currentActionId: null,
  currentActionType: null,
  variables: {},
  completedActions: [],
  errorActionId: null,
  errorMessage: null,

  startDebug: (macroId) => set({
    active: true,
    macroId,
    currentActionId: null,
    currentActionType: null,
    variables: {},
    completedActions: [],
    errorActionId: null,
    errorMessage: null,
  }),

  stopDebug: () => set({
    active: false,
    macroId: null,
    currentActionId: null,
    currentActionType: null,
    variables: {},
    completedActions: [],
    errorActionId: null,
    errorMessage: null,
  }),

  setPaused: (actionId, actionType, variables) => set({
    currentActionId: actionId,
    currentActionType: actionType,
    variables,
  }),

  setActionCompleted: (actionId, variables) => set((state) => ({
    completedActions: [...state.completedActions, actionId],
    variables,
  })),

  setActionError: (actionId, error, variables) => set({
    errorActionId: actionId,
    errorMessage: error,
    variables,
  }),

  setFinished: (variables) => set({
    active: false,
    currentActionId: null,
    currentActionType: null,
    variables,
  }),

  step: async () => {
    await window.keyflow.engine.call('debug_step', {});
  },

  continueExecution: async () => {
    await window.keyflow.engine.call('debug_continue', {});
  },

  stopExecution: async () => {
    await window.keyflow.engine.call('debug_stop', { macro_id: get().macroId });
  },
}));
