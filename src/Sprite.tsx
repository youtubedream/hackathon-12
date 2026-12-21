import { useEffect, useState, type ReactNode } from 'react'

const files = import.meta.glob<string>('./sprites/*.{png,webp,jpg,jpeg,svg}', {
  eager: true, import: 'default', query: '?url',
})

type Sheet = { url: string; frames: number; width: number; height: number }
const sheets = new Map<string, Promise<Sheet | null>>()

for (const [path, url] of Object.entries(files)) {
  const match = path.match(/\/([a-z-]+)(?:\.([1-9]\d*))?\.[a-z]+$/)
  if (!match) continue
  const [, name, count] = match
  const frames = Number(count ?? 1)
  sheets.set(name, new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const width = img.naturalWidth / frames
      const height = img.naturalHeight
      resolve(Number.isInteger(width) && width > 0 && height > 0
        ? { url, frames, width, height } : null)
    }
    img.onerror = () => resolve(null)
    img.src = url
  }))
}

type Props = {
  name: string
  width: number
  height: number
  x?: number
  y?: number
  frame?: number
  children: ReactNode
}

export function Sprite({ name, width, height, x = 0, y = 0, frame = 0, children }: Props) {
  const [loaded, setLoaded] = useState<{ name: string; sheet: Sheet }>()
  useEffect(() => {
    let active = true
    sheets.get(name)?.then(sheet => {
      if (active && sheet) setLoaded({ name, sheet })
    })
    return () => { active = false }
  }, [name])

  if (loaded?.name !== name) return <>{children}</>
  const sheet = loaded.sheet
  const offset = (frame % sheet.frames) * sheet.width
  return (
    <svg x={x} y={y} width={width} height={height} aria-hidden
      viewBox={`0 0 ${sheet.width} ${sheet.height}`} pointerEvents="none">
      <svg width={sheet.width} height={sheet.height} style={{ overflow: 'hidden' }}>
        <image href={sheet.url} x={-offset} width={sheet.width * sheet.frames}
          height={sheet.height} style={{ imageRendering: 'pixelated' }} />
      </svg>
    </svg>
  )
}
