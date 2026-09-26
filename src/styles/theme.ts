export const theme = {
  // Backgrounds — macOS light (Keyboard Maestro)
  bg: '#ECECEC',          // editor canvas / window background (light gray)
  bgPanel: '#FFFFFF',     // white content panels / tile bodies
  bgSidebar: '#E8E8EA',   // source-list sidebars (groups / macros)
  bgInput: '#FFFFFF',     // input fields
  bgHover: '#E0E0E4',     // row hover
  bgActive: '#D6D6DB',    // pressed / active
  bgSelected: '#0A63E0',  // focused source-list selection (blue)
  bgToolbar: '#E6E6E9',   // toolbars
  bgDropzone: '#E6EEFB',  // drop target tint

  // Borders
  border: '#D3D3D7',      // standard separators
  borderLight: '#C3C3C9', // control borders (slightly stronger)
  borderFocus: '#0A82E1', // focus ring

  // Text
  text: '#1F1F22',        // primary (near-black)
  textBright: '#000000',  // emphasis
  textDim: '#6B6B70',     // secondary label
  textMuted: '#9C9CA2',   // tertiary / placeholder
  textAccent: '#0A63E0',  // links / trigger tokens
  textOnSelect: '#FFFFFF',// text on blue selection

  // Accents
  accent: '#0A63E0',      // macOS selection blue
  accentHover: '#1E72EC',
  accentLight: '#E1ECFB', // light blue tint surfaces
  success: '#2DA44E',
  error: '#E5484D',
  warning: '#C18A1A',
  info: '#0A82E1',

  // Action colors (kept for fallbacks; live colors come from models/action.ts)
  actionClipboard: '#2BA9BE',
  actionControl: '#549C4C',
  actionExecute: '#C7912E',
  actionFile: '#D9772E',
  actionInterface: '#3E86C9',
  actionNotification: '#D7A12C',
  actionSystem: '#5887B0',
  actionVariable: '#79A23F',
  actionWeb: '#2E9E80',
  actionError: '#E5484D',

  // Sizes
  groupsColumnWidth: 168,
  macroListColumnWidth: 240,
  sidebarWidth: 220,
  variablesPanelWidth: 260,
  toolbarHeight: 36,
  triggerSectionHeight: 140,

  // Radius
  radius: 5,
  radiusLg: 8,
} as const

export type Theme = typeof theme
