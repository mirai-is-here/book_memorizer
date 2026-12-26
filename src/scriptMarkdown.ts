import { parseDocument, stringify } from 'yaml'
import type { Character, DraftSection, ScriptDocument } from './library'

const format = 'book-memorizer/v1'
const characterId = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseHeader(source: string): Omit<ScriptDocument, 'sections'> {
  const document = parseDocument(source)
  if (document.errors.length || document.warnings.length) {
    throw new Error('冒頭の YAML を読み込めません。項目名と字下げを確認してください。')
  }
  let header: unknown
  try {
    header = document.toJS({ maxAliasCount: 0 })
  } catch {
    throw new Error('冒頭の YAML に参照を使わず、台本情報を直接記載してください。')
  }
  if (!isRecord(header) || header.format !== format) {
    throw new Error(`形式を確認してください。format に ${format} を指定します。`)
  }
  if (typeof header.title !== 'string' || !header.title.trim()) {
    throw new Error('冒頭の title に台本のタイトルを指定してください。')
  }
  if (header.setting !== undefined && typeof header.setting !== 'string') {
    throw new Error('台本全体のメモ（setting）は文字列で指定してください。')
  }
  if (header.characters !== undefined && !Array.isArray(header.characters)) {
    throw new Error('characters は登場人物の一覧として指定してください。')
  }

  const ids = new Set<string>()
  const characters = (header.characters ?? []).map((character: unknown): Character => {
    if (!isRecord(character) || typeof character.id !== 'string' || !characterId.test(character.id)
      || typeof character.name !== 'string' || !character.name.trim()) {
      throw new Error('登場人物には、半角英数字で始まる ID と表示名が必要です。')
    }
    if (ids.has(character.id)) throw new Error(`登場人物 ID「${character.id}」が重複しています。`)
    if (character.description !== undefined && typeof character.description !== 'string') {
      throw new Error(`登場人物「${character.id}」の紹介は文字列で指定してください。`)
    }
    ids.add(character.id)
    return { id: character.id, name: character.name.trim(), description: character.description }
  })

  return { title: header.title.trim(), setting: header.setting, characters }
}

function numberKey(number: string): string {
  return number.replace(/^0+(?=[0-9])/, '')
}

export function parseScriptMarkdown(source: string): ScriptDocument {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end === -1) {
    throw new Error('ファイルの先頭に --- で囲んだ台本情報が必要です。')
  }

  const header = parseHeader(lines.slice(1, end).join('\n'))
  const speakers = new Set(header.characters?.map(({ id }) => id))
  const numbers = new Set<string>()
  const sections: DraftSection[] = []
  let section: DraftSection | undefined
  let index = end + 1

  function fail(message: string): never {
    throw new Error(`${index + 1} 行目: ${message}`)
  }

  function block(first: string, prefix: string): string {
    const parts = [first]
    while (lines[index + 1]?.startsWith(prefix)) {
      index += 1
      parts.push(lines[index].slice(prefix.length))
    }
    return parts.join('\n')
  }

  for (; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line.trim()) continue

    const heading = line.match(/^##[ \t]+(.+?)\s*$/)
    if (heading) {
      if (section && !section.entries.length) fail(`「${section.title}」にセリフやト書きがありません。`)
      section = { title: heading[1], entries: [] }
      sections.push(section)
      continue
    }
    if (!section) fail('本文は ## で始まるセクション見出しから書いてください。')

    const setting = line.match(/^>[ \t]+舞台設定[:：][ \t]?(.*)$/)
    if (setting) {
      if (section.setting !== undefined || section.entries.length) {
        fail('舞台設定はセクションの冒頭に1回だけ指定してください。')
      }
      section.setting = block(setting[1], '> ')
      continue
    }

    const direction = line.match(/^(?:（(.*)）|\((.*)\)|ト書き[:：][ \t]?(.*))$/)
    if (direction) {
      section.entries.push({ kind: 'stage-direction', text: block(direction[1] ?? direction[2] ?? direction[3], '  ') })
      continue
    }

    const dialogue = line.match(/^\[([0-9]+)\][ \t]+(?:@([A-Za-z0-9][A-Za-z0-9_-]*))?[:：][ \t]?(.*)$/)
    if (!dialogue) fail('セリフは「[001] @話者ID：本文」の形式で指定してください。')
    const [, number, speakerId, firstLine] = dialogue
    const key = numberKey(number)
    if (key === '0') fail('セリフ番号は1以上の数字で指定してください。')
    if (numbers.has(key)) fail(`セリフ番号「${number}」が重複しています。`)
    if (speakerId && !speakers.has(speakerId)) fail(`話者 ID「${speakerId}」が登場人物一覧にありません。`)
    numbers.add(key)

    const text = block(firstLine, '  ')
    if (!text.trim()) fail('セリフ本文が空です。')
    const reading = lines[index + 1]?.match(/^>[ \t]+読み[:：][ \t]?(.*)$/)
    if (reading) index += 1
    section.entries.push({
      kind: 'dialogue', number, speakerId, text,
      reading: reading ? block(reading[1], '> ') : undefined,
    })
  }
  if (!sections.length || !section?.entries.length) {
    throw new Error('セクションにはセリフまたはト書きを入れてください。')
  }
  return { ...header, sections }
}

export function writeScriptMarkdown(script: ScriptDocument): string {
  const characters = [...(script.characters ?? [])]
  const names = new Map(characters.map(({ name, id }) => [name, id]))
  const ids = new Set(characters.map(({ id }) => id))
  const numbers = new Set(script.sections.flatMap(({ entries }) => entries.flatMap(
    (entry) => entry.kind === 'dialogue' && entry.number ? [numberKey(entry.number)] : [],
  )))
  let nextCharacter = 1
  let nextNumber = 1

  function registerSpeaker(name: string): string {
    const existing = names.get(name)
    if (existing) return existing
    let id = `role-${nextCharacter++}`
    while (ids.has(id)) id = `role-${nextCharacter++}`
    ids.add(id)
    names.set(name, id)
    characters.push({ id, name })
    return id
  }

  const body: string[] = []
  for (const section of script.sections) {
    body.push(`## ${section.title}`)
    if (section.setting !== undefined) {
      body.push(`> 舞台設定： ${section.setting.split('\n').join('\n> ')}`, '')
    }
    for (const entry of section.entries) {
      const [first, ...continuation] = entry.text.split('\n')
      if (entry.kind === 'stage-direction') {
        body.push(`（${first}）`)
      } else {
        let number = entry.number
        if (!number) {
          while (numbers.has(String(nextNumber))) nextNumber += 1
          number = String(nextNumber++).padStart(3, '0')
        }
        const speakerId = entry.speakerId ?? (entry.speaker && registerSpeaker(entry.speaker))
        body.push(`[${number}] ${speakerId ? `@${speakerId}` : ''}： ${first}`)
      }
      body.push(...continuation.map((line) => `  ${line}`))
      if (entry.kind === 'dialogue' && entry.reading !== undefined) {
        body.push(`> 読み： ${entry.reading.split('\n').join('\n> ')}`)
      }
    }
    body.push('')
  }

  const header = stringify({
    format,
    title: script.title,
    ...(script.setting !== undefined && { setting: script.setting }),
    characters,
  }, { lineWidth: 0 })
  return `---\n${header}---\n\n${body.join('\n')}`
}
