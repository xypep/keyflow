/** The services of the action “Ask AI”. Any other model can be typed in, the first is the default. */
export const AI_PROVIDERS = {
  claude: { label: 'Claude', models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'] },
  openai: { label: 'ChatGPT', models: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna'] },
  ollama: { label: 'Ollama', models: ['llama3.2', 'qwen3', 'gemma3'] },
} as const

export type AiProvider = keyof typeof AI_PROVIDERS
