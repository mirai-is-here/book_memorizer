import type { ScriptEntry } from './library'

/** Return section entry indexes whose text contains the normalized query. */
export function findScriptMatches(entries: readonly ScriptEntry[], value: string): number[] {
  const query = value.trim().normalize('NFC').toLocaleLowerCase('ja-JP')
  if (!query) return []

  const matches: number[] = []
  entries.forEach((entry, index) => {
    if (entry.text.normalize('NFC').toLocaleLowerCase('ja-JP').includes(query)) matches.push(index)
  })
  return matches
}
