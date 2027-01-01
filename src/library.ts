export interface Dialogue {
  id: string
  kind: 'dialogue'
  speaker?: string
  speakerId?: string
  number?: string
  reading?: string
  text: string
}

interface StageDirection {
  id: string
  kind: 'stage-direction'
  text: string
}

export type ScriptEntry = Dialogue | StageDirection
export type DraftEntry = Omit<StageDirection, 'id'> | Omit<Dialogue, 'id'>
export type DraftSection = { title: string; setting?: string; entries: DraftEntry[] }

export interface Character {
  id: string
  name: string
  description?: string
}

export interface ScriptDocument {
  title: string
  setting?: string
  characters?: Character[]
  sections: DraftSection[]
}

export function isDialogue(entry: ScriptEntry): entry is Dialogue {
  return entry.kind === 'dialogue'
}

export const practiceDate = new Intl.DateTimeFormat('ja-JP', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

interface PracticeRecord {
  practiceCount: number
  lastPracticedAt: number | null
  memorized: boolean
}

export interface Section extends PracticeRecord {
  id: string
  title: string
  setting?: string
  entries: ScriptEntry[]
  practiceHistory?: PracticeHistoryRecord[]
  practiceBaseline?: PracticeBaseline
}

export interface PracticeHistoryRecord {
  id: string
  recordedAt: number
  scriptId: string
  sectionId: string
}

export interface PracticeBaseline {
  practiceCount: number
  lastPracticedAt: number | null
}

export interface Script {
  formatVersion: 2
  id: string
  title: string
  createdAt: number
  setting?: string
  characters?: Character[]
  sections: Section[]
}

type LegacyDialogue = Omit<Dialogue, 'kind'> & PracticeRecord & { kind?: 'dialogue' }
type LegacyEntry = LegacyDialogue | StageDirection
type StoredScript = Script | (Omit<Script, 'formatVersion' | 'sections'> & { sections: LegacyEntry[] })

interface Recording {
  // The existing IndexedDB key path stores the ID of the individual dialogue.
  sectionId: string
  file: File
}

let connection: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('book-memorizer', 1)

      request.onupgradeneeded = () => {
        request.result.createObjectStore('scripts', { keyPath: 'id' })
        request.result.createObjectStore('recordings', { keyPath: 'sectionId' })
      }
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => {
          database.close()
          connection = undefined
        }
        resolve(database)
      }
      request.onerror = () => reject(request.error)
    }).catch((error: unknown) => {
      connection = undefined
      throw error
    })
  }

  return connection
}

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function finishWrite(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

function parseEntry(line: string): DraftEntry {
  const direction = line.match(/^(?:ト書き\s*[:：]\s*(.+)|（(.+)）|\((.+)\))$/)
  if (direction) {
    return { kind: 'stage-direction', text: (direction[1] ?? direction[2] ?? direction[3]).trim() }
  }

  const dialogue = line.match(/^([^:：]+?)\s*[:：]\s*(.+)$/)
  if (dialogue) {
    return { kind: 'dialogue', speaker: dialogue[1].trim(), text: dialogue[2].trim() }
  }
  return { kind: 'dialogue', text: line }
}

export function parseScript(text: string): DraftSection[] {
  const sections: DraftSection[] = []
  let title = ''
  let entries: DraftEntry[] = []

  for (const line of text.split(/\r\n?|\n/).map((part) => part.trim()).filter(Boolean)) {
    const heading = line.match(/^##\s+(.+)$/)
    if (heading) {
      if (entries.length) sections.push({ title: title || `セクション ${sections.length + 1}`, entries })
      title = heading[1]
      entries = []
    } else {
      entries.push(parseEntry(line))
    }
  }
  if (entries.length) sections.push({ title: title || `セクション ${sections.length + 1}`, entries })
  return sections
}

export function normalizeScript(stored: StoredScript, sampleSections?: DraftSection[]): Script {
  if ('formatVersion' in stored) {
    return { ...stored, sections: stored.sections.map((section) => {
      if (section.practiceBaseline && section.practiceHistory) return section
      const history = section.practiceHistory ?? []
      return {
        ...section,
        practiceHistory: history,
        practiceBaseline: section.practiceBaseline ?? {
          practiceCount: Math.max(0, section.practiceCount - history.length),
          lastPracticedAt: section.lastPracticedAt,
        },
      }
    }) }
  }

  const entries = stored.sections
  const sampleEntries = sampleSections?.flatMap((section) => section.entries)
  const matchesSample = sampleEntries?.length === entries.length && sampleEntries.every((entry, index) => {
    const previous = entries[index]
    if (entry.text !== previous.text) return false
    if (entry.kind === 'stage-direction') return previous.kind === 'stage-direction'
    return previous.kind !== 'stage-direction' && entry.speaker === previous.speaker
  })
  const layout = matchesSample && sampleSections
    ? sampleSections.map(({ title, entries }) => ({ title, length: entries.length }))
    : [{ title: 'セクション 1', length: entries.length }]
  let offset = 0
  const sections = layout.map(({ title, length }, index): Section => {
    const part = entries.slice(offset, offset + length)
    offset += length
    const dialogues = part.filter((entry): entry is LegacyDialogue => entry.kind !== 'stage-direction')
    const latest = dialogues.reduce((date, entry) => Math.max(date, entry.lastPracticedAt ?? 0), 0)

    return {
      id: `${stored.id}:section:${index + 1}`,
      title,
      entries: part.map((entry): ScriptEntry => entry.kind === 'stage-direction'
        ? entry
        : { id: entry.id, kind: 'dialogue', speaker: entry.speaker, text: entry.text }),
      practiceCount: dialogues.reduce((count, entry) => count + entry.practiceCount, 0),
      lastPracticedAt: latest || null,
      memorized: dialogues.length > 0 && dialogues.every((entry) => entry.memorized),
      practiceHistory: [],
      practiceBaseline: {
        practiceCount: dialogues.reduce((count, entry) => count + entry.practiceCount, 0),
        lastPracticedAt: latest || null,
      },
    }
  })
  return { ...stored, formatVersion: 2, sections }
}

export async function listScripts(): Promise<Script[]> {
  const database = await openDatabase()
  const scripts: StoredScript[] = await readRequest(database.transaction('scripts').objectStore('scripts').getAll())
  return scripts.map((script) => normalizeScript(script))
    .sort((a, b) => b.createdAt - a.createdAt || a.title.localeCompare(b.title, 'ja'))
}

export function scriptRecordingIds(stored: StoredScript): string[] {
  // The recordings store uses entry IDs, including the original IDs in legacy scripts.
  return [...new Set(normalizeScript(stored).sections.flatMap(({ entries }) => entries.map(({ id }) => id)))]
}

export async function deleteScript(scriptId: string): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction(['scripts', 'recordings'], 'readwrite')
  const finished = finishWrite(transaction)
  const scripts = transaction.objectStore('scripts')
  const recordings = transaction.objectStore('recordings')
  const request = scripts.get(scriptId)
  request.onsuccess = () => {
    try {
      const stored: StoredScript | undefined = request.result
      if (stored) scriptRecordingIds(stored).forEach((id) => recordings.delete(id))
      scripts.delete(scriptId)
    } catch {
      transaction.abort()
    }
  }
  await finished
}

export async function addScript(
  title: string,
  sections: DraftSection[],
  { savedId, setting, characters }: { savedId?: string; setting?: string; characters?: Character[] } = {},
): Promise<Script> {
  const script: Script = {
    formatVersion: 2,
    id: savedId ?? crypto.randomUUID(),
    title,
    setting,
    characters,
    createdAt: Date.now(),
    sections: sections.map((section) => ({
      id: crypto.randomUUID(),
      title: section.title,
      setting: section.setting,
      entries: section.entries.map((entry) => ({ ...entry, id: crypto.randomUUID() })),
      practiceCount: 0,
      lastPracticedAt: null,
      memorized: false,
      practiceHistory: [],
      practiceBaseline: { practiceCount: 0, lastPracticedAt: null },
    })),
  }
  const database = await openDatabase()
  const transaction = database.transaction('scripts', 'readwrite')
  const store = transaction.objectStore('scripts')
  let result = script
  if (savedId) {
    // Reopening the sample, including across tabs, preserves its existing section IDs.
    const existing = store.get(savedId)
    existing.onsuccess = () => {
      const stored: StoredScript | undefined = existing.result
      if (stored) {
        result = normalizeScript(stored, sections)
        if (!('formatVersion' in stored) || (setting !== undefined && result.setting === undefined)) {
          result = { ...result, setting: result.setting ?? setting }
          store.put(result)
        }
      } else {
        store.add(script)
      }
    }
  } else {
    store.add(script)
  }
  await finishWrite(transaction)
  return result
}

async function updateScript(scriptId: string, update: (script: Script) => boolean): Promise<Script> {
  const database = await openDatabase()
  const transaction = database.transaction('scripts', 'readwrite')
  const store = transaction.objectStore('scripts')
  const request = store.get(scriptId)
  let result: Script | undefined

  request.onsuccess = () => {
    const stored: StoredScript | undefined = request.result
    const script = stored && normalizeScript(stored)
    if (!script || !update(script)) {
      transaction.abort()
      return
    }

    store.put(script)
    result = script
  }

  await finishWrite(transaction)
  if (!result) throw new Error('Script or section not found')
  return result
}

export function updateSection(
  scriptId: string,
  sectionId: string,
  action: 'practice' | 'toggle-memorized',
): Promise<Script> {
  return updateScript(scriptId, (script) => {
    const section = script.sections.find(({ id }) => id === sectionId)
    if (!section) return false
    if (action === 'practice') {
      const recordedAt = Date.now()
      section.practiceHistory ??= []
      section.practiceBaseline ??= { practiceCount: section.practiceCount, lastPracticedAt: section.lastPracticedAt }
      section.practiceHistory.push({ id: crypto.randomUUID(), recordedAt, scriptId, sectionId })
      refreshPracticeSummary(section)
    } else {
      section.memorized = !section.memorized
    }
    return true
  })
}

function refreshPracticeSummary(section: Section): void {
  const records = section.practiceHistory ?? []
  const latestRecord = records.reduce((latest, record) => Math.max(latest, record.recordedAt), 0)
  const baseline = section.practiceBaseline ?? { practiceCount: 0, lastPracticedAt: null }
  section.practiceCount = baseline.practiceCount + records.length
  section.lastPracticedAt = Math.max(baseline.lastPracticedAt ?? 0, latestRecord) || null
}

export function deletePracticeRecord(scriptId: string, sectionId: string, recordId: string): Promise<Script> {
  return updateScript(scriptId, (script) => {
    const section = script.sections.find(({ id }) => id === sectionId)
    if (!section) return false
    section.practiceHistory ??= []
    section.practiceBaseline ??= { practiceCount: section.practiceCount, lastPracticedAt: section.lastPracticedAt }
    const remaining = section.practiceHistory.filter(({ id }) => id !== recordId)
    if (remaining.length === section.practiceHistory.length) return false
    section.practiceHistory = remaining
    refreshPracticeSummary(section)
    return true
  })
}

export function updateSetting(scriptId: string, setting: string): Promise<Script> {
  return updateScript(scriptId, (script) => {
    script.setting = setting
    return true
  })
}

export function applyDialogueReading(script: Script, sectionId: string, dialogueId: string, reading: string): boolean {
  const entry = script.sections.find(({ id }) => id === sectionId)?.entries.find(({ id }) => id === dialogueId)
  if (!entry || !isDialogue(entry)) return false
  const normalized = reading.trim()
  if (normalized) entry.reading = normalized
  else delete entry.reading
  return true
}

export function updateDialogueReading(scriptId: string, sectionId: string, dialogueId: string, reading: string): Promise<Script> {
  return updateScript(scriptId, (script) => applyDialogueReading(script, sectionId, dialogueId, reading))
}

export async function loadRecordings(sections: Dialogue[]): Promise<Map<string, File>> {
  const database = await openDatabase()
  const store = database.transaction('recordings').objectStore('recordings')
  const recordings: (Recording | undefined)[] = await Promise.all(
    sections.map(({ id }) => readRequest(store.get(id))),
  )
  const files = new Map<string, File>()
  for (const recording of recordings) {
    if (recording) files.set(recording.sectionId, recording.file)
  }
  return files
}

export async function saveRecording(sectionId: string, file: File): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('recordings', 'readwrite')
  const recording: Recording = { sectionId, file }
  transaction.objectStore('recordings').put(recording)
  await finishWrite(transaction)
}

export async function deleteRecording(dialogueId: string): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('recordings', 'readwrite')
  transaction.objectStore('recordings').delete(dialogueId)
  await finishWrite(transaction)
}
