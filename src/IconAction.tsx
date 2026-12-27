import { ActionIcon, Tooltip } from '@mantine/core'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function IconHint({ label, children }: { label: string; children: ReactNode }) {
  return <Tooltip label={label} events={{ hover: true, focus: true, touch: false }} withinPortal>
    <span className="icon-hint">{children}</span>
  </Tooltip>
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
}

export function IconButton({ label, className, children, ...props }: IconButtonProps) {
  return (
    <IconHint label={label}>
      <ActionIcon type="button" aria-label={label} variant="subtle" size={44} {...props}
        className={['icon-action', className].filter(Boolean).join(' ')}>
        {children}
      </ActionIcon>
    </IconHint>
  )
}
