import { useState, useRef } from 'react'
import { theme } from '../../styles/theme'

interface ImportDialogProps {
  onClose: () => void
  onFileSelected: (file: File, source: 'kf' | 'km' | 'pa' | 'v1') => void
}

function detectFormat(filename: string): 'kf' | 'km' | 'pa' | 'v1' | null {
  const ext = filename.split('.').pop()?.toLowerCase()
  if (ext === 'keyflow' || ext === 'zip') return 'kf'
  if (ext === 'kmmacros' || ext === 'xml') return 'km'
  if (ext === 'pad' || ext === 'robin') return 'pa'
  if (ext === 'txt') return 'v1' // V1 profiles are .txt by default
  return null
}

const ACCEPT_ALL = '.keyflow,.zip,.kmmacros,.xml,.pad,.txt,.robin'

const formats = [
  { id: 'kf' as const, label: 'KF', subtitle: 'KeyFlow', color: theme.accent, accept: '.keyflow,.zip' },
  { id: 'km' as const, label: 'KM', subtitle: 'Keyboard Maestro', color: theme.success, accept: '.kmmacros,.xml' },
  { id: 'v1' as const, label: 'V1', subtitle: 'KeyFlow V1', color: '#e5986d', accept: '.txt' },
]

export function ImportDialog({ onClose, onFileSelected }: ImportDialogProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [selectedFormat, setSelectedFormat] = useState<'kf' | 'km' | 'pa' | 'v1' | null>(null)

  const handleFile = (file: File, source?: 'kf' | 'km' | 'pa' | 'v1') => {
    const fmt = source || detectFormat(file.name)
    if (!fmt) {
      setError(`Unknown file type: .${file.name.split('.').pop()}`)
      return
    }
    setError(null)
    onFileSelected(file, fmt)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  const handleCircleClick = (fmt: typeof formats[0]) => {
    setSelectedFormat(fmt.id)
    if (fileRef.current) {
      fileRef.current.accept = fmt.accept
      fileRef.current.click()
    }
  }

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file, selectedFormat || undefined)
    e.target.value = ''
    setSelectedFormat(null)
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '440px',
          background: theme.bgPanel,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radiusLg,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 18px',
          borderBottom: `1px solid ${theme.border}`,
        }}>
          <span style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>Import Workflow</span>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              color: theme.textDim,
              fontSize: '16px',
              cursor: 'pointer',
              padding: '2px 6px',
              borderRadius: theme.radius,
              border: 'none',
            }}
          >
            x
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 18px' }}>
          {/* Format circles */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '28px', marginBottom: '20px' }}>
            {formats.map((fmt) => (
              <div
                key={fmt.id}
                onClick={() => handleCircleClick(fmt)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: fmt.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                  fontWeight: 700,
                  color: '#fff',
                  transition: 'transform 0.15s, box-shadow 0.15s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'scale(1.08)'
                  e.currentTarget.style.boxShadow = `0 4px 12px ${fmt.color}44`
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)'
                  e.currentTarget.style.boxShadow = 'none'
                }}
                >
                  {fmt.label}
                </div>
                <span style={{ fontSize: '11px', color: theme.textDim }}>{fmt.subtitle}</span>
              </div>
            ))}
          </div>

          {/* Divider */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            margin: '16px 0',
          }}>
            <div style={{ flex: 1, height: '1px', background: theme.border }} />
            <span style={{ fontSize: '11px', color: theme.textMuted }}>or</span>
            <div style={{ flex: 1, height: '1px', background: theme.border }} />
          </div>

          {/* Drag and drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
            onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true) }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={() => {
              setSelectedFormat(null)
              if (fileRef.current) {
                fileRef.current.accept = ACCEPT_ALL
                fileRef.current.click()
              }
            }}
            style={{
              border: `2px dashed ${isDragOver ? theme.accent : theme.borderLight}`,
              borderRadius: theme.radiusLg,
              padding: '28px 16px',
              textAlign: 'center',
              cursor: 'pointer',
              background: isDragOver ? `${theme.accent}11` : 'transparent',
              transition: 'all 0.15s',
            }}
          >
            <div style={{ fontSize: '13px', color: isDragOver ? theme.accent : theme.text, marginBottom: '6px' }}>
              {isDragOver ? 'Drop file here' : 'Drop a file here or click to browse'}
            </div>
            <div style={{ fontSize: '11px', color: theme.textMuted }}>
              .keyflow, .kmmacros, .xml, .txt, .pad, .robin
            </div>
          </div>

          {/* Error */}
          {error && (
            <div style={{ marginTop: '10px', fontSize: '12px', color: theme.error, textAlign: 'center' }}>
              {error}
            </div>
          )}
        </div>

        {/* Hidden file input */}
        <input
          ref={fileRef}
          type="file"
          style={{ display: 'none' }}
          onChange={handleFileInput}
        />
      </div>
    </div>
  )
}
