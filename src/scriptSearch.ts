import type { ScriptEntry } from './library'

/** Search section text, or an exact dialogue number when prefixed with #. */
export function findScriptMatches(entries: readonly ScriptEntry[], value: string,
  numbers?: ReadonlyMap<string, string>): number[] {
  const query = value.trim().normalize('NFC').toLocaleLowerCase('ja-JP')
  if (!query) return []

  if (query.startsWith('#')) {
    const number = query.slice(1)
    if (!/^[0-9]+$/.test(number)) return []
    const normalized = number.replace(/^0+/, '')
    if (!normalized) return []
    return entries.flatMap((entry, index) => {
      if (entry.kind !== 'dialogue') return []
      const candidate = numbers?.get(entry.id) ?? entry.number
      return candidate?.replace(/^0+/, '') === normalized ? [index] : []
    })
  }

  const matches: number[] = []
  entries.forEach((entry, index) => {
    if (entry.text.normalize('NFC').toLocaleLowerCase('ja-JP').includes(query)) matches.push(index)
  })
  return matches
}
