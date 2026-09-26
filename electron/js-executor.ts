import vm from 'vm'
import { clipboard } from 'electron'

export interface JsExecutorContext {
  variables: Record<string, string>
  timeout: number
}

export interface JsExecutorResult {
  result: string
  variables: Record<string, string>
  logs: string[]
}

/**
 * Execute JavaScript code in a sandboxed vm context with access to macro variables.
 * Returns the result and any modified variables.
 */
export function executeJavaScript(
  script: string,
  context: JsExecutorContext,
): JsExecutorResult {
  const vars = { ...context.variables }
  const logs: string[] = []

  // Build the kf API that the script can use
  const kf = {
    getVariable: (name: string): string => {
      return vars[name] || ''
    },
    setVariable: (name: string, value: string) => {
      vars[name] = String(value)
    },
    getClipboard: (): string => {
      return clipboard.readText()
    },
    setClipboard: (text: string) => {
      clipboard.writeText(String(text))
    },
    log: (...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    },
  }

  const sandbox = {
    kf,
    console: {
      log: (...args: unknown[]) => {
        logs.push(args.map(String).join(' '))
      },
      error: (...args: unknown[]) => {
        logs.push('[error] ' + args.map(String).join(' '))
      },
      warn: (...args: unknown[]) => {
        logs.push('[warn] ' + args.map(String).join(' '))
      },
    },
    JSON,
    Math,
    Date,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    String,
    Number,
    Boolean,
    Array,
    Object,
    RegExp,
    Map,
    Set,
    Error,
    encodeURIComponent,
    decodeURIComponent,
    encodeURI,
    decodeURI,
    atob: (s: string) => Buffer.from(s, 'base64').toString(),
    btoa: (s: string) => Buffer.from(s).toString('base64'),
  }

  // Wrap script in an async IIFE so users can use return statements
  const wrappedScript = `(function() { ${script} })()`

  const vmContext = vm.createContext(sandbox)

  try {
    const result = vm.runInContext(wrappedScript, vmContext, {
      timeout: context.timeout || 10000,
      filename: 'macro-script.js',
    })

    return {
      result: result !== undefined ? String(result) : '',
      variables: vars,
      logs,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`JavaScript execution error: ${message}`)
  }
}
