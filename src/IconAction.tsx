import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function IconHint({ label, children }: { label: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number; below: boolean } | null>(null)
  const visible = (hovered || focused) && !dismissed

  useEffect(() => {
    if (!visible) return

    function updatePosition() {
      const button = anchor.current
      if (!button) return
      const rect = button.getBoundingClientRect()
      const scrollArea = button.closest('.script-scroll')?.getBoundingClientRect()
      const visibleTop = Math.max(0, scrollArea?.top ?? 0)
      const visibleBottom = Math.min(window.innerHeight, scrollArea?.bottom ?? window.innerHeight)
      if (rect.bottom <= visibleTop || rect.top >= visibleBottom) {
        setPosition(null)
        return
      }

      const below = rect.top < 72
      const maxWidth = Math.min(11 * 16, window.innerWidth / 2)
      setPosition({
        top: below ? rect.bottom + 6 : rect.top - 6,
        left: Math.max(6, Math.min(rect.left, window.innerWidth - maxWidth - 6)),
        below,
      })
    }

    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true)
    }

    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('keydown', dismiss)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('keydown', dismiss)
    }
  }, [visible])

  return (
    <span className="icon-hint" ref={anchor}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
          setDismissed(false)
          setHovered(true)
        }
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => { setDismissed(false); setFocused(true) }}
      onBlur={() => setFocused(false)}>
      {children}
      {visible && position && createPortal(
        <span className={position.below ? 'icon-tooltip icon-tooltip-below' : 'icon-tooltip'} aria-hidden="true"
          style={{ top: position.top, left: position.left }}>{label}</span>,
        document.body,
      )}
    </span>
  )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
}

export function IconButton({ label, className, children, ...props }: IconButtonProps) {
  return (
    <IconHint label={label}>
      <button type="button" aria-label={label} {...props} className={['icon-action', className].filter(Boolean).join(' ')}>
        {children}
      </button>
    </IconHint>
  )
}
