/**
 * Power Automate Desktop .pad / Robin language importer
 *
 * PA Desktop exports flows as Robin scripts — a line-based syntax:
 *   MouseAndKeyboard.SendKeys Text: 'Hello'
 *   Display.ShowMessage Title: 'Alert' Message: 'Done'
 *   Variables.SetVariable Name: 'myVar' Value: '123'
 *
 * We parse each line, map known PA actions to KeyFlow equivalents,
 * and create import_error nodes for unsupported/cloud-only actions.
 */

import { v4 as uuid } from 'uuid'
import type { MacroAction } from '../store/macroStore'

export interface PAImportResult {
  name: string
  actions: MacroAction[]
  totalActions: number
  unsupportedCount: number
  warnings: string[]
  errors: string[]
}

// Map of PA Robin action names to KeyFlow action types
const PA_ACTION_MAP: Record<string, {
  type: string
  transform: (params: Record<string, string>) => Record<string, unknown>
}> = {
  // Keyboard & Mouse
  'MouseAndKeyboard.SendKeys': {
    type: 'type_text',
    transform: (p) => ({ text: p.Text || p.Keys || '' }),
  },
  'MouseAndKeyboard.PressRelease': {
    type: 'type_keystroke',
    transform: (p) => ({ key: p.Key || '', modifiers: [] }),
  },
  'MouseAndKeyboard.MoveMouse': {
    type: 'move_click_mouse',
    transform: (p) => ({
      x: parseInt(p.X || '0'),
      y: parseInt(p.Y || '0'),
      button: 'left',
      clickType: 'single',
      relative: false,
    }),
  },
  'MouseAndKeyboard.Click': {
    type: 'move_click_mouse',
    transform: (p) => ({
      x: parseInt(p.X || '0'),
      y: parseInt(p.Y || '0'),
      button: (p.Button || 'left').toLowerCase(),
      clickType: p.ClickType === 'DoubleClick' ? 'double' : 'single',
      relative: false,
    }),
  },
  // Clipboard
  'Clipboard.SetText': {
    type: 'set_clipboard_text',
    transform: (p) => ({ text: p.Text || '' }),
  },
  'Clipboard.GetText': {
    type: 'set_variable',
    transform: (p) => ({ variable: p.ClipboardText || 'clipboard', value: '' }),
  },
  // Variables
  'Variables.SetVariable': {
    type: 'set_variable',
    transform: (p) => ({ variable: p.Name || '', value: p.Value || '' }),
  },
  'Variables.IncreaseVariable': {
    type: 'set_variable_calc',
    transform: (p) => ({
      variable: p.Name || p.Variable || '',
      expression: `%${p.Name || p.Variable || ''}% + ${p.IncrementValue || '1'}`,
    }),
  },
  // Display / Notification
  'Display.ShowMessage': {
    type: 'alert',
    transform: (p) => ({ title: p.Title || 'Message', message: p.Message || '' }),
  },
  'Display.ShowNotification': {
    type: 'system_notification',
    transform: (p) => ({ title: p.Title || 'Notification', message: p.Message || p.Body || '' }),
  },
  // Flow control
  'WAIT': {
    type: 'pause',
    transform: (p) => ({ duration: Math.round(parseFloat(p.Duration || '1') * 1000) }),
  },
  'Wait.WaitFor': {
    type: 'pause',
    transform: (p) => ({ duration: Math.round(parseFloat(p.Duration || '1') * 1000) }),
  },
  'IF': {
    type: 'if_then_else',
    transform: () => ({ condition: { type: 'true', value: '' } }),
  },
  'LOOP': {
    type: 'repeat',
    transform: (p) => ({ count: parseInt(p.Times || p.IterationsCount || '5') }),
  },
  'FOR EACH': {
    type: 'for_each',
    transform: (p) => ({ source: 'lines', value: p.ValueToIterate || '', variable: p.CurrentItem || 'item' }),
  },
  // File
  'File.Copy': {
    type: 'copy_file',
    transform: (p) => ({ source: p.File || p.Source || '', destination: p.Destination || '' }),
  },
  'File.Move': {
    type: 'move_file',
    transform: (p) => ({ source: p.File || p.Source || '', destination: p.Destination || '' }),
  },
  'File.Delete': {
    type: 'delete_file',
    transform: (p) => ({ path: p.File || p.Path || '' }),
  },
  'File.ReadText': {
    type: 'read_file',
    transform: (p) => ({ path: p.File || '', variable: p.Contents || 'fileContent' }),
  },
  'File.WriteText': {
    type: 'write_file',
    transform: (p) => ({ path: p.File || '', text: p.TextToWrite || '', append: p.AppendNewLine === 'True' }),
  },
  'Folder.Create': {
    type: 'create_folder',
    transform: (p) => ({ path: p.NewFolder || p.Path || '' }),
  },
  // System
  'System.RunApplication': {
    type: 'open_file',
    transform: (p) => ({ path: p.ApplicationPath || p.Application || '' }),
  },
  'System.TerminateProcess': {
    type: 'quit_app',
    transform: (p) => ({ appName: p.ProcessName || '', force: true }),
  },
  // Web
  'WebAutomation.LaunchBrowser': {
    type: 'open_url',
    transform: (p) => ({ url: p.Url || p.URL || '' }),
  },
  // Execute
  'Scripting.RunPowershell': {
    type: 'execute_shell_script',
    transform: (p) => ({ script: p.Code || p.Script || '', shell: 'powershell', timeout: 30000, variable: p.ScriptOutput || 'scriptOutput' }),
  },
  'Scripting.RunCmd': {
    type: 'execute_shell_script',
    transform: (p) => ({ script: p.Command || '', shell: 'cmd', timeout: 30000, variable: p.Output || 'scriptOutput' }),
  },
  'Scripting.RunJavascript': {
    type: 'execute_javascript',
    transform: (p) => ({ script: p.Code || '', timeout: 10000, variable: p.Result || 'jsResult' }),
  },
}

// Cloud-only PA actions that can't run locally
const CLOUD_ONLY_ACTIONS = new Set([
  'SharePoint', 'OneDrive', 'Outlook', 'Excel.Online', 'Teams',
  'PowerApps', 'Dataverse', 'AzureAD', 'HTTP', 'Connectors',
])

/**
 * Parse a Robin script string and convert to KeyFlow actions.
 */
export function importPAFlow(robinScript: string, flowName?: string): PAImportResult {
  const warnings: string[] = []
  const errors: string[] = []
  const actions: MacroAction[] = []
  let totalActions = 0
  let unsupportedCount = 0

  const lines = robinScript.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

  for (const line of lines) {
    // Skip structural keywords (END, ELSE, etc.)
    if (/^(END|ELSE|CASE|DEFAULT|ON BLOCK ERROR|END IF|END LOOP|END FOR)$/i.test(line)) {
      continue
    }

    totalActions++

    // Parse: ActionName Param1: Value1 Param2: 'Value2'
    const actionMatch = line.match(/^(FOR EACH|[A-Za-z_.]+)(?=\s|$)(.*)$/)
    if (!actionMatch) {
      actions.push(makeErrorAction(line, 'Power Automate', 'Unparseable line'))
      unsupportedCount++
      warnings.push(`Unparseable: ${line}`)
      continue
    }

    const actionName = actionMatch[1].trim()
    const paramsStr = actionMatch[2].trim()
    const params = parseRobinParams(paramsStr)

    const mapping = PA_ACTION_MAP[actionName]
    if (mapping) {
      actions.push({
        id: uuid(),
        type: mapping.type,
        params: mapping.transform(params),
      })
      continue
    }

    // Check if it's a cloud-only action
    const isCloud = Array.from(CLOUD_ONLY_ACTIONS).some((prefix) =>
      actionName.startsWith(prefix)
    )

    const message = isCloud
      ? 'Cloud-only action — requires Power Automate cloud connector'
      : 'Unsupported Power Automate action'

    actions.push(makeErrorAction(actionName, 'Power Automate', message))
    unsupportedCount++
    warnings.push(`${actionName}: ${message}`)
  }

  return {
    name: flowName || 'Imported PA Flow',
    actions,
    totalActions,
    unsupportedCount,
    warnings,
    errors,
  }
}

function makeErrorAction(originalType: string, source: string, message: string): MacroAction {
  return {
    id: uuid(),
    type: 'import_error',
    params: { originalType, originalSource: source, message },
  }
}

/**
 * Parse Robin parameter string: Key1: Value1 Key2: 'Quoted Value'
 */
function parseRobinParams(str: string): Record<string, string> {
  const params: Record<string, string> = {}
  // Match Key: Value or Key: 'Quoted Value' patterns
  const regex = /(\w+):\s*(?:'([^']*)'|"([^"]*)"|(\S+))/g
  let match
  while ((match = regex.exec(str)) !== null) {
    const key = match[1]
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    params[key] = value
  }
  return params
}
