import { spawn, ChildProcess } from 'child_process'
import path from 'path'
import { EventEmitter } from 'events'

export interface RpcRequest {
  id: number
  method: string
  params?: Record<string, unknown>
}

export interface RpcResponse {
  id: number
  result?: unknown
  error?: string
}

export interface RpcEvent {
  event: string
  data: unknown
}

type RpcMessage = RpcResponse | RpcEvent

function isRpcEvent(msg: RpcMessage): msg is RpcEvent {
  return 'event' in msg
}

export class RustBridge extends EventEmitter {
  private process: ChildProcess | null = null
  private nextId = 1
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private buffer = ''
  private enginePath: string

  constructor() {
    super()

    // In development, use the debug build; in production, use the bundled binary
    const isDev = process.env.NODE_ENV !== 'production'
    if (isDev) {
      // Try GNU target first (default), then plain debug
      const gnuPath = path.join(__dirname, '..', 'rust-engine', 'target', 'x86_64-pc-windows-gnu', 'debug', 'keyflow-engine.exe')
      const plainPath = path.join(__dirname, '..', 'rust-engine', 'target', 'debug', 'keyflow-engine.exe')
      const fs = require('fs')
      this.enginePath = fs.existsSync(gnuPath) ? gnuPath : plainPath
    } else {
      this.enginePath = path.join(process.resourcesPath, 'keyflow-engine.exe')
    }
  }

  start(): void {
    if (this.process) return

    console.log('[RustBridge] Starting engine:', this.enginePath)

    try {
      this.process = spawn(this.enginePath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (err) {
      console.error('[RustBridge] Failed to spawn engine:', err)
      // In dev mode, the Rust binary might not be built yet
      console.warn('[RustBridge] Engine not found. Run "npm run build:rust" to compile the Rust engine.')
      return
    }

    // Decodes characters that are split between two chunks
    this.process.stdout?.setEncoding('utf-8')
    this.process.stdout?.on('data', (chunk: string) => {
      this.buffer += chunk
      this.processBuffer()
    })

    this.process.stderr?.on('data', (chunk: Buffer) => {
      console.error('[RustEngine]', chunk.toString('utf-8').trim())
    })

    this.process.on('close', (code) => {
      console.log('[RustBridge] Engine exited with code:', code)
      this.process = null
      // Reject all pending requests
      for (const [id, { reject }] of this.pending) {
        reject(new Error(`Engine exited with code ${code}`))
        this.pending.delete(id)
      }
      this.emit('engine-event', { event: 'engine_exited', data: { code } })
    })

    this.process.on('error', (err) => {
      console.error('[RustBridge] Engine error:', err)
    })
  }

  private processBuffer(): void {
    // Each message is a single line of JSON
    const lines = this.buffer.split('\n')
    // Keep the last incomplete line in the buffer
    this.buffer = lines.pop() || ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue

      try {
        const msg: RpcMessage = JSON.parse(trimmed)

        if (isRpcEvent(msg)) {
          // It's an event from the engine
          this.emit('engine-event', msg)
          this.emit(msg.event, msg.data)
        } else {
          // It's a response to a request
          const pending = this.pending.get(msg.id)
          if (pending) {
            this.pending.delete(msg.id)
            if (msg.error) {
              pending.reject(new Error(msg.error))
            } else {
              pending.resolve(msg.result)
            }
          }
        }
      } catch (err) {
        console.error('[RustBridge] Failed to parse message:', trimmed, err)
      }
    }
  }

  async call(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.process?.stdin?.writable) {
      throw new Error('Engine not running')
    }

    const id = this.nextId++
    const request: RpcRequest = { id, method }
    if (params) request.params = params

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })

      const json = JSON.stringify(request) + '\n'
      this.process!.stdin!.write(json, (err) => {
        if (err) {
          this.pending.delete(id)
          reject(err)
        }
      })

      // Timeout after 30 seconds
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id)
          reject(new Error(`Request ${method} timed out`))
        }
      }, 30000)
    })
  }

  /** The engine ends itself when its input closes, after releasing all keys. */
  stop(): void {
    const engine = this.process
    if (engine) {
      this.process = null
      engine.stdin?.end()
      setTimeout(() => engine.kill(), 5000).unref()
    }
  }

  get isRunning(): boolean {
    return this.process !== null && !this.process.killed
  }
}

// Singleton instance
export const rustBridge = new RustBridge()
