'use client'

import type { Ref } from 'react'
import { asPoints, nextBullet } from '../draft'
import { FIELD } from './styles'

// The text is kept with "- " in front of each point; the box shows a real bullet there. Both are one character, so
// the cursor stays where it is.
const shown = (text: string) => text.replace(/^- /gm, '• ')
const kept = (text: string) => text.replace(/^• /gm, '- ')

/** A text box that holds a list: every line is a point, whether it was tapped or typed. */
export function PointsBox({
  value,
  onChange,
  maxLength,
  ...box
}: {
  value: string
  onChange: (value: string) => void
  maxLength: number
  rows: number
  placeholder: string
  ref?: Ref<HTMLTextAreaElement>
  id?: string
  required?: boolean
  'aria-label'?: string
}) {
  // The bullets count too: without room for them the text stays as it was typed.
  const write = (next: string) => {
    if (next !== value && next.length <= maxLength) onChange(next)
  }
  return (
    <textarea
      {...box}
      value={shown(value)}
      maxLength={maxLength}
      onChange={(event) => {
        const field = event.currentTarget
        const text = shown(field.value)
        if (text !== field.value) {
          // A typed "- " turns into a bullet; changing the text would otherwise send the cursor to the end.
          const at = field.selectionStart
          field.value = text
          field.setSelectionRange(at, at)
        }
        onChange(kept(text))
      }}
      onKeyDown={(event) => {
        const field = event.currentTarget
        const plain = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey
        if (!plain || event.nativeEvent.isComposing || field.selectionStart !== field.value.length) return
        const next = nextBullet(value)
        if (!next) return
        event.preventDefault()
        write(next)
      }}
      onBlur={() => write(asPoints(value))}
      className={FIELD}
    />
  )
}
