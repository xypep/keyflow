import type { IconName } from '../components/ui/Icon'
import type { Page } from '../store/uiStore'

export const PAGES: Record<Page, { title: string; icon: IconName }> = {
  loading: { title: 'Starting KeyFlow', icon: 'loader' },
  dashboard: { title: 'Dashboard', icon: 'dashboard' },
  macros: { title: 'Macros', icon: 'zap' },
  editor: { title: 'Editor', icon: 'zap' },
  agent: { title: 'Agent', icon: 'network' },
  insights: { title: 'Insights', icon: 'chart' },
  test: { title: 'Test window', icon: 'flask' },
  recorder: { title: 'Recorder', icon: 'record' },
  templates: { title: 'Templates', icon: 'template' },
  import: { title: 'Import', icon: 'import' },
  settings: { title: 'Settings', icon: 'gear' },
}

export const NAVIGATION: { section: string; pages: Page[] }[] = [
  { section: 'Workspace', pages: ['dashboard', 'macros', 'agent'] },
  { section: 'Tools', pages: ['insights', 'test', 'recorder', 'templates', 'import'] },
  { section: 'App', pages: ['settings'] },
]
