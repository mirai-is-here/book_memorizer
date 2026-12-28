import type { Character } from './library'

export function CharacterDetails({ characters }: { characters: Character[] }) {
  return (
    <dl className="character-details">
      {characters.map((character) => (
        <div key={character.id} className={character.description ? 'character-detail' : 'character-detail character-name-only'}>
          <dt>{character.name}</dt>
          <dd className="muted setting-text">{character.description ?? ''}</dd>
        </div>
      ))}
    </dl>
  )
}
