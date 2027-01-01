import { useState } from 'react'
import { countDependencies, downloadExport } from '../../services/exportService'
import { downloadKMExport } from '../../services/kmExportService'
import { useMacroStore, type Macro } from '../../store/macroStore'
import { plural } from '../../utils/format'
import { Button, Dialog, Field, Segmented, Switch, toast } from '../ui'

export function ExportDialog({ macro, onClose }: { macro: Macro; onClose: () => void }) {
  const dependencies = countDependencies(macro, useMacroStore((s) => s.macros))
  const [format, setFormat] = useState<'keyflow' | 'km'>('keyflow')
  const [includeDependencies, setIncludeDependencies] = useState(true)
  const [author, setAuthor] = useState('')
  const [description, setDescription] = useState('')
  const [version, setVersion] = useState('1.0.0')

  const save = async () => {
    try {
      if (format === 'km') downloadKMExport(macro)
      else await downloadExport({ macro, includeDependencies, author, description, version })
      toast(`“${macro.name}” exported`, { type: 'success' })
      onClose()
    } catch (err) {
      toast('The export failed', { type: 'error', description: String(err) })
    }
  }

  return (
    <Dialog
      title={`Export “${macro.name}”`}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="download" onClick={() => void save()}>Export</Button>
      </>}
    >
      <div className="form-stack">
        <Segmented block label="Format" value={format} onChange={setFormat} options={[{ value: 'keyflow', label: 'KeyFlow (.keyflow)' }, { value: 'km', label: 'Keyboard Maestro' }]} />
        {format === 'keyflow' ? <>
          <Field label="Author">{(id) => <input id={id} className="input" value={author} onChange={(e) => setAuthor(e.target.value)} />}</Field>
          <Field label="Description">{(id) => <textarea id={id} className="textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
          <Field label="Version">{(id) => <input id={id} className="input" value={version} onChange={(e) => setVersion(e.target.value)} />}</Field>
          {dependencies > 0 && <Switch showLabel label={`Include ${plural(dependencies, 'macro')} that it starts`} checked={includeDependencies} onChange={setIncludeDependencies} />}
        </> : <p className="field-hint">Actions that Keyboard Maestro does not have become comments.</p>}
      </div>
    </Dialog>
  )
}
