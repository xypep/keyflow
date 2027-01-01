import { getActionMeta, type ActionType } from '../../models/action'
import { useMacroStore, type MacroAction } from '../../store/macroStore'
import { Icon } from '../ui'
import { ClipboardActionConfig } from './ClipboardActions'
import { InterfaceActionConfig } from './InterfaceActions'
import { ControlFlowActionConfig } from './ControlFlowActions'
import { FileActionConfig } from './FileActions'
import { SystemActionConfig } from './SystemActions'
import { NotificationActionConfig } from './NotificationActions'
import { VariableActionConfig } from './VariableActions'
import { WebActionConfig } from './WebActions'
import { AiActionConfig } from './AiActions'
import { TextActionConfig } from './TextActions'
import { PromptActionConfig } from './PromptActions'
import { ExecuteActionConfig } from './ExecuteActions'
import { ImageActionConfig } from './ImageActions'
import { WindowActionConfig } from './WindowActions'
import { MediaActionConfig } from './MediaActions'
import { BrowserActionConfig } from './BrowserActions'
import { ImageManipActionConfig } from './ImageManipActions'
import { TelegramActionConfig } from './TelegramActions'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

/** The settings of an action, as they appear in the list and in the side panel */
export function ActionConfig({ action, macroId, className = '' }: { action: MacroAction; macroId: string; className?: string }) {
  const updateAction = useMacroStore((s) => s.updateAction)
  const description = getActionMeta(action.type as ActionType)?.description
  return (
    <div className={`mc-config ${className}`}>
      <CategoryConfig action={action} onChange={(params) => updateAction(macroId, action.id, params)} />
      {description && <p className="mc-config-desc"><Icon name="info" size={14} />{description}</p>}
    </div>
  )
}

function CategoryConfig({ action, onChange }: ActionConfigProps) {
  const meta = getActionMeta(action.type as ActionType)
  if (!meta) {
    return <p className="mc-config-empty">Unknown action type: {action.type}</p>
  }

  switch (meta.category) {
    case 'clipboard':
      return <ClipboardActionConfig action={action} onChange={onChange} />
    case 'interface':
      return <InterfaceActionConfig action={action} onChange={onChange} />
    case 'control_flow':
      return <ControlFlowActionConfig action={action} onChange={onChange} />
    case 'file':
      return <FileActionConfig action={action} onChange={onChange} />
    case 'system':
      return <SystemActionConfig action={action} onChange={onChange} />
    case 'notification':
      return <NotificationActionConfig action={action} onChange={onChange} />
    case 'variable':
      return <VariableActionConfig action={action} onChange={onChange} />
    case 'web':
      if (action.type === 'ask_ai') return <AiActionConfig action={action} onChange={onChange} />
      return <WebActionConfig action={action} onChange={onChange} />
    case 'text':
      return <TextActionConfig action={action} onChange={onChange} />
    case 'execute':
      return <ExecuteActionConfig action={action} onChange={onChange} />
    case 'prompt':
      return <PromptActionConfig action={action} onChange={onChange} />
    case 'image':
      return <ImageActionConfig action={action} onChange={onChange} />
    case 'window':
      return <WindowActionConfig action={action} onChange={onChange} />
    case 'media':
      return <MediaActionConfig action={action} onChange={onChange} />
    case 'browser':
      return <BrowserActionConfig action={action} onChange={onChange} />
    case 'image_manip':
      return <ImageManipActionConfig action={action} onChange={onChange} />
    case 'telegram':
      return <TelegramActionConfig action={action} onChange={onChange} />
    default:
      return <p className="mc-config-empty">Config not available for this action type.</p>
  }
}
