import { ActionIcon, Menu } from '@mantine/core'
import { IconDots, IconMicrophone, IconPencil, IconTrash, IconUpload } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'

function intersects(a: DOMRect, b: { top: number; bottom: number; left: number; right: number }) {
  return a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right
}

export function focusDialogueMenu(viewport: HTMLElement | null, entryId: string) {
  const target = viewport?.querySelector<HTMLButtonElement>(`[data-dialogue-menu="${CSS.escape(entryId)}"]`)
  if (target && viewport && intersects(target.getBoundingClientRect(), viewport.getBoundingClientRect())) {
    target.focus({ preventScroll: true })
  } else viewport?.focus({ preventScroll: true })
}

interface DialogueMenuProps {
  entryId: string
  number: string
  viewport: HTMLElement | null
  hasReading: boolean
  hasAudio: boolean
  disabled: boolean
  audioReady: boolean
  microphoneSupported: boolean
  onEditReading: () => void
  onDeleteReading: () => void
  onUpload: (file: File) => void
  onRecord: () => void
  onDeleteAudio: () => void
}

export function DialogueMenu(props: DialogueMenuProps) {
  const [opened, setOpened] = useState(false)
  const [detached, setDetached] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const dropdown = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const ownsFocus = useRef(false)

  useEffect(() => {
    if (!opened) return
    const anchor = trigger.current
    const viewport = props.viewport
    const trackFocus = () => {
      ownsFocus.current = !!dropdown.current?.contains(document.activeElement) || document.activeElement === anchor
    }
    const focusFallback = () => {
      if (ownsFocus.current || dropdown.current?.contains(document.activeElement) || document.activeElement === anchor) {
        viewport?.focus({ preventScroll: true })
      }
    }
    function checkAnchor() {
      if (!anchor || !viewport) return
      const rect = anchor.getBoundingClientRect()
      const visual = window.visualViewport
      const top = visual?.offsetTop ?? 0
      const left = visual?.offsetLeft ?? 0
      if (!anchor.isConnected || !intersects(rect, viewport.getBoundingClientRect())
        || !intersects(rect, { top, left, bottom: top + (visual?.height ?? innerHeight), right: left + (visual?.width ?? innerWidth) })) {
        setDetached(true)
        setOpened(false)
        focusFallback()
      }
    }
    const observer = new IntersectionObserver(checkAnchor, { root: viewport })
    if (anchor) observer.observe(anchor)
    document.addEventListener('scroll', checkAnchor, true)
    document.addEventListener('focusin', trackFocus)
    window.addEventListener('resize', checkAnchor)
    window.visualViewport?.addEventListener('resize', checkAnchor)
    checkAnchor()
    trackFocus()
    return () => {
      observer.disconnect()
      document.removeEventListener('scroll', checkAnchor, true)
      document.removeEventListener('focusin', trackFocus)
      window.removeEventListener('resize', checkAnchor)
      window.visualViewport?.removeEventListener('resize', checkAnchor)
      // Virtualization can remove the focused popup together with its anchor.
      if (!anchor?.isConnected) focusFallback()
    }
  }, [opened, props.viewport])

  useEffect(() => {
    if (props.disabled) setOpened(false)
  }, [props.disabled])

  return <>
    <Menu opened={opened} onChange={(next) => { if (next) setDetached(false); setOpened(next) }}
      returnFocus={!detached} position="bottom-end" floatingStrategy="fixed" withinPortal
      middlewares={{ flip: true, shift: { padding: 8, crossAxis: true } }} hideDetached transitionProps={{ duration: 0 }}>
      <Menu.Target>
        <ActionIcon ref={trigger} className="icon-action" variant="subtle" size={44} type="button"
          data-dialogue-menu={props.entryId} disabled={props.disabled}
          aria-label={`セリフ ${props.number} の操作`} title={`セリフ ${props.number} の操作`}>
          <IconDots aria-hidden="true" />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown ref={dropdown} className="dialogue-menu">
        <Menu.Label className="dialogue-menu-label">セリフ {props.number}</Menu.Label>
        <Menu.Item leftSection={<IconPencil size={18} aria-hidden="true" />}
          onClick={() => { setDetached(true); props.onEditReading() }}>
          {props.hasReading ? '読み方を編集' : '読み方を登録'}
        </Menu.Item>
        {props.hasReading && <Menu.Item onClick={props.onDeleteReading}>読み方を削除</Menu.Item>}
        <Menu.Divider />
        <Menu.Item disabled={!props.audioReady} leftSection={<IconUpload size={18} aria-hidden="true" />}
          onClick={() => input.current?.click()}>{props.hasAudio ? '音声を差し替え' : '音声を登録'}</Menu.Item>
        {props.microphoneSupported && <Menu.Item disabled={!props.audioReady}
          leftSection={<IconMicrophone size={18} aria-hidden="true" />} onClick={props.onRecord}>
          {props.hasAudio ? '録音で差し替え' : '録音'}
        </Menu.Item>}
        {props.hasAudio && <Menu.Item color="red" leftSection={<IconTrash size={18} aria-hidden="true" />}
          onClick={props.onDeleteAudio}>登録音声を削除</Menu.Item>}
      </Menu.Dropdown>
    </Menu>
    <input ref={input} hidden aria-hidden="true" type="file" tabIndex={-1}
      accept="audio/*,.m4a,.webm,.opus" disabled={props.disabled || !props.audioReady}
      aria-label={`セリフ ${props.number} の音声を${props.hasAudio ? '差し替え' : '登録'}`}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) props.onUpload(file)
      }} />
  </>
}
