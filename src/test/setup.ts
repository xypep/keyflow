import { beforeEach } from 'vitest'
import { loadDocuments } from '../services/storage'

// Without an app behind it, the storage is empty
beforeEach(() => loadDocuments())
