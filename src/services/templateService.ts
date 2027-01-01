/**
 * Template Service - Starter macro templates
 *
 * Pre-built macros that users can browse and import as starting points.
 */

import { v4 as uuid } from 'uuid'
import { cloneAction, createAction, newActionId } from '../models/createAction'
import type { MacroAction, MacroTrigger, MacroVariable } from '../store/macroStore'
import { addImportedMacros } from './importFile'

export interface Template {
  id: string
  name: string
  category: 'Text' | 'Files' | 'Windows' | 'Productivity' | 'System'
  description: string
  actions: MacroAction[]
  triggers: MacroTrigger[]
  variables: MacroVariable[]
}

function act(type: string, params: Record<string, unknown>, children?: MacroAction[]): MacroAction {
  return { id: uuid(), type, params, ...(children ? { children } : {}) }
}

function actIf(
  condition: Record<string, unknown>,
  thenActions: MacroAction[],
  elseActions?: MacroAction[]
): MacroAction {
  return {
    id: uuid(),
    type: 'if_then_else',
    params: { condition },
    thenActions,
    elseActions: elseActions || [],
  }
}

export const templates: Template[] = [
  // === TEXT ===
  {
    id: 'tpl-text-expander',
    name: 'Text Expander',
    category: 'Text',
    description: 'Type an abbreviation and it expands to full text. Set up common phrases you type often.',
    actions: [
      act('set_clipboard_text', { text: 'Thank you for reaching out! I will get back to you within 24 hours.' }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'typed_string', enabled: true, config: { string: ';ty' } }],
    variables: [],
  },
  {
    id: 'tpl-case-converter',
    name: 'UPPERCASE Selection',
    category: 'Text',
    description: 'Select text and press the hotkey to convert it to UPPERCASE.',
    actions: [
      act('copy', {}),
      act('pause', { duration: 100 }),
      act('filter_clipboard', { filter: 'uppercase' }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'U', modifiers: ['ctrl', 'shift'] } }],
    variables: [],
  },
  {
    id: 'tpl-lowercase',
    name: 'lowercase Selection',
    category: 'Text',
    description: 'Select text and press the hotkey to convert it to lowercase.',
    actions: [
      act('copy', {}),
      act('pause', { duration: 100 }),
      act('filter_clipboard', { filter: 'lowercase' }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'L', modifiers: ['ctrl', 'shift'] } }],
    variables: [],
  },
  {
    id: 'tpl-lorem-ipsum',
    name: 'Lorem Ipsum Generator',
    category: 'Text',
    description: 'Insert a paragraph of Lorem Ipsum placeholder text at the cursor.',
    actions: [
      act('set_clipboard_text', {
        text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
      }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'typed_string', enabled: true, config: { string: ';lorem' } }],
    variables: [],
  },
  {
    id: 'tpl-date-stamp',
    name: 'Insert Date Stamp',
    category: 'Text',
    description: 'Insert the current date and time at the cursor position.',
    actions: [
      act('execute_javascript', {
        script: 'const now = new Date(); kf.setVariable("dateStr", now.toLocaleDateString() + " " + now.toLocaleTimeString()); return "ok";',
        timeout: 5000,
        variable: 'result',
      }),
      act('set_clipboard_text', { text: '%dateStr%' }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'D', modifiers: ['ctrl', 'shift'] } }],
    variables: [{ name: 'dateStr', value: '' }],
  },

  {
    id: 'tpl-ask-ai',
    name: 'Explain Selection with AI',
    category: 'Text',
    description: 'Select text and press the hotkey. An AI explains it in a few sentences. Needs an API key in the settings, or Ollama.',
    actions: [
      act('copy', {}),
      act('pause', { duration: 200 }),
      act('execute_javascript', { script: 'kf.setVariable("selection", kf.getClipboard()); return "ok";', timeout: 5000, variable: 'result' }),
      act('ask_ai', {
        ...createAction('ask_ai').params,
        prompt: 'Explain this text in at most five simple sentences:\n\n%selection%',
        system: 'Answer in the language of the text. Plain text only, without an introduction.',
        variable: 'explanation',
      }),
      act('alert', { title: 'Explained by AI', message: '%explanation%' }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'Y', modifiers: ['ctrl', 'shift'] } }],
    variables: [{ name: 'selection', value: '' }, { name: 'explanation', value: '' }],
  },

  // === FILES ===
  {
    id: 'tpl-backup-folder',
    name: 'Backup Folder to ZIP',
    category: 'Files',
    description: 'Compress a folder into a ZIP archive with a timestamp in the filename.',
    actions: [
      act('execute_shell_script', {
        script: '$folder = "C:\\Users\\$env:USERNAME\\Documents\\MyProject"\n$date = Get-Date -Format "yyyy-MM-dd_HHmmss"\n$dest = "C:\\Users\\$env:USERNAME\\Desktop\\Backup_$date.zip"\nCompress-Archive -Path $folder -DestinationPath $dest -Force\nWrite-Output "Backed up to $dest"',
        shell: 'powershell',
        timeout: 60000,
        variable: 'backupResult',
      }),
      act('system_notification', { title: 'Backup Complete', message: '%backupResult%' }),
    ],
    triggers: [],
    variables: [{ name: 'backupResult', value: '' }],
  },
  {
    id: 'tpl-organize-downloads',
    name: 'Organize Downloads Folder',
    category: 'Files',
    description: 'Sort files in the Downloads folder into subfolders by file type (Images, Documents, Videos, etc.).',
    actions: [
      act('execute_shell_script', {
        script: [
          '$dl = "$env:USERPROFILE\\Downloads"',
          '$map = @{',
          '  "Images" = "*.jpg","*.jpeg","*.png","*.gif","*.bmp","*.svg","*.webp"',
          '  "Documents" = "*.pdf","*.doc","*.docx","*.xls","*.xlsx","*.ppt","*.pptx","*.txt","*.csv"',
          '  "Videos" = "*.mp4","*.avi","*.mkv","*.mov","*.wmv"',
          '  "Music" = "*.mp3","*.wav","*.flac","*.aac","*.ogg"',
          '  "Archives" = "*.zip","*.rar","*.7z","*.tar","*.gz"',
          '}',
          'foreach ($folder in $map.Keys) {',
          '  $dest = Join-Path $dl $folder',
          '  if (!(Test-Path $dest)) { New-Item -ItemType Directory -Path $dest | Out-Null }',
          '  foreach ($ext in $map[$folder]) {',
          '    Get-ChildItem -Path $dl -Filter $ext -File | Move-Item -Destination $dest -Force',
          '  }',
          '}',
          'Write-Output "Downloads organized!"',
        ].join('\n'),
        shell: 'powershell',
        timeout: 30000,
        variable: 'organizeResult',
      }),
      act('system_notification', { title: 'Downloads Organized', message: '%organizeResult%' }),
    ],
    triggers: [],
    variables: [{ name: 'organizeResult', value: '' }],
  },

  // === WINDOWS ===
  {
    id: 'tpl-app-launcher',
    name: 'Quick App Launcher',
    category: 'Windows',
    description: 'Launch your most-used applications with a single hotkey. Edit the path to customize.',
    actions: [
      act('open_file', { path: 'notepad.exe' }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'N', modifiers: ['ctrl', 'alt'] } }],
    variables: [],
  },
  {
    id: 'tpl-close-all-windows',
    name: 'Close All Windows',
    category: 'Windows',
    description: 'Close all open application windows. Useful for quickly cleaning up your desktop.',
    actions: [
      act('execute_shell_script', {
        script: 'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.ProcessName -ne "explorer" } | ForEach-Object { $_.CloseMainWindow() | Out-Null }',
        shell: 'powershell',
        timeout: 10000,
        variable: 'closeResult',
      }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'W', modifiers: ['ctrl', 'alt', 'shift'] } }],
    variables: [{ name: 'closeResult', value: '' }],
  },
  {
    id: 'tpl-workspace-setup',
    name: 'Workspace Setup',
    category: 'Windows',
    description: 'Launch multiple apps at once to set up your workspace. Customize the apps and positions.',
    actions: [
      act('comment', { text: 'Customize the apps below to match your workflow' }),
      act('open_file', { path: 'notepad.exe' }),
      act('pause', { duration: 500 }),
      act('open_file', { path: 'calc.exe' }),
      act('pause', { duration: 500 }),
      act('open_url', { url: 'https://www.google.com' }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'W', modifiers: ['ctrl', 'alt'] } }],
    variables: [],
  },

  // === PRODUCTIVITY ===
  {
    id: 'tpl-quick-screenshot',
    name: 'Quick Screenshot + Paste',
    category: 'Productivity',
    description: 'Take a screenshot of the active window and paste it into the current application.',
    actions: [
      act('type_keystroke', { key: 'PrintScreen', modifiers: ['alt'] }),
      act('pause', { duration: 300 }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'S', modifiers: ['ctrl', 'alt'] } }],
    variables: [],
  },
  {
    id: 'tpl-pomodoro-timer',
    name: 'Pomodoro Timer',
    category: 'Productivity',
    description: '25-minute work timer with a notification when time is up.',
    actions: [
      act('system_notification', { title: 'Pomodoro Started', message: 'Focus for 25 minutes!' }),
      act('pause', { duration: 1500000 }),
      act('system_notification', { title: 'Pomodoro Complete!', message: 'Time for a 5-minute break.' }),
      act('beep', { frequency: 1000, duration: 500 }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'P', modifiers: ['ctrl', 'alt'] } }],
    variables: [],
  },
  {
    id: 'tpl-meeting-notes',
    name: 'Meeting Notes Template',
    category: 'Productivity',
    description: 'Insert a formatted meeting notes template at the cursor.',
    actions: [
      act('execute_javascript', {
        script: 'const now = new Date(); kf.setVariable("meetingDate", now.toLocaleDateString()); return "ok";',
        timeout: 5000,
        variable: 'result',
      }),
      act('set_clipboard_text', {
        text: '=== Meeting Notes ===\nDate: %meetingDate%\nAttendees: \nAgenda:\n  1. \n  2. \n  3. \n\nNotes:\n  - \n\nAction Items:\n  [ ] \n  [ ] \n\nNext Meeting: ',
      }),
      act('paste', {}),
    ],
    triggers: [{ id: uuid(), type: 'typed_string', enabled: true, config: { string: ';meeting' } }],
    variables: [{ name: 'meetingDate', value: '' }],
  },

  // === SYSTEM ===
  {
    id: 'tpl-volume-mute',
    name: 'Quick Mute Toggle',
    category: 'System',
    description: 'Toggle system audio mute/unmute with a hotkey.',
    actions: [
      act('set_volume', { level: 0, action: 'mute' }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'M', modifiers: ['ctrl', 'alt'] } }],
    variables: [],
  },
  {
    id: 'tpl-system-info',
    name: 'System Info to Clipboard',
    category: 'System',
    description: 'Copy system information (OS, CPU, RAM, disk space) to the clipboard.',
    actions: [
      act('execute_shell_script', {
        script: [
          '$os = (Get-CimInstance Win32_OperatingSystem).Caption',
          '$cpu = (Get-CimInstance Win32_Processor).Name',
          '$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)',
          '$disk = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { "$($_.DeviceID) $([math]::Round($_.FreeSpace/1GB,1))GB free / $([math]::Round($_.Size/1GB,1))GB" }',
          'Write-Output "OS: $os`nCPU: $cpu`nRAM: ${ram}GB`nDisk: $($disk -join \', \')"',
        ].join('\n'),
        shell: 'powershell',
        timeout: 10000,
        variable: 'sysInfo',
      }),
      act('set_clipboard_text', { text: '%sysInfo%' }),
      act('system_notification', { title: 'System Info', message: 'Copied to clipboard!' }),
    ],
    triggers: [{ id: uuid(), type: 'hotkey', enabled: true, config: { key: 'I', modifiers: ['ctrl', 'alt'] } }],
    variables: [{ name: 'sysInfo', value: '' }],
  },
  {
    id: 'tpl-empty-recycle',
    name: 'Empty Recycle Bin',
    category: 'System',
    description: 'Empty the Windows Recycle Bin with a single hotkey.',
    actions: [
      act('execute_shell_script', {
        script: 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue\nWrite-Output "Recycle Bin emptied"',
        shell: 'powershell',
        timeout: 10000,
        variable: 'result',
      }),
      act('system_notification', { title: 'Recycle Bin', message: 'Recycle Bin has been emptied.' }),
    ],
    triggers: [],
    variables: [{ name: 'result', value: '' }],
  },
]

/**
 * Get templates grouped by category.
 */
/** Add a macro made from a template, disabled. Returns its id. */
export function createFromTemplate(template: Template, groupId?: string): string {
  const [id] = addImportedMacros([{
    name: template.name,
    actions: template.actions.map(cloneAction),
    triggers: template.triggers.map((t) => ({ ...structuredClone(t), id: newActionId() })),
    variables: structuredClone(template.variables),
  }], groupId ? { id: groupId } : { name: 'Templates' })
  return id
}
