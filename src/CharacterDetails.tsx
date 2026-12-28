import type { Character } from './library'
import { useId, useState } from 'react'
import { IconChevronDown } from '@tabler/icons-react'

function CharacterDetail({ character }: { character: Character }) {
  const [expanded, setExpanded] = useState(true)
  const descriptionId = useId()
  const hasDescription = !!character.description?.trim()

  return (
    <div className={hasDescription ? 'character-detail' : 'character-detail character-name-only'}>
      <dt>{hasDescription ? (
        <button className="character-disclosure" type="button" aria-expanded={expanded}
          aria-controls={descriptionId} aria-label={`${character.name}の詳細を${expanded ? '折りたたむ' : '展開'}`}
          onClick={() => setExpanded((value) => !value)}>
          <span>{character.name}</span>
          <IconChevronDown aria-hidden="true" size={18} />
        </button>
      ) : character.name}</dt>
      <dd id={descriptionId} className="muted setting-text" hidden={!hasDescription || !expanded}>
        {character.description ?? ''}
      </dd>
    </div>
  )
}

export function CharacterDetails({ characters }: { characters: Character[] }) {
  return (
    <dl className="character-details">
      {characters.map((character) => (
        <CharacterDetail key={JSON.stringify([character.id, character.name, character.description])} character={character} />
      ))}
    </dl>
  )
}
