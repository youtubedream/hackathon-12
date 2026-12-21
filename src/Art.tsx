import { Sprite } from './Sprite'

export function Gift({ green = false }) {
  return (
    <Sprite name={green ? 'gift-green' : 'gift-red'} width={40} height={40}>
      <svg viewBox="0 0 10 10" width="40" height="40" aria-hidden>
        <path fill="#30212b" d="M1 2h8v8H1zM2 0h6v2H2z" />
        <path fill={green ? '#25b483' : '#ee3e46'} d="M2 3h6v6H2z" />
        <path fill="#ffca4c" d="M4 2h2v7H4zM2 5h6v1H2zM3 1h4v1H3z" />
      </svg>
    </Sprite>
  )
}

const colors: Record<string, string> = {
  factory: '#f16b44', hub: '#ab83de', red: '#f35454', green: '#20af8a',
}

export function Building({ id }: { id: string }) {
  const name = id === 'red' || id === 'green' ? 'house-' + id : id
  return (
    <Sprite name={name} width={160} height={144}>
      <svg width="160" height="144" viewBox="0 0 40 36" aria-hidden>
        <path fill="#30212b" d="M3 5h34v23H3zM14 28h12v5H14z" />
        <path fill={colors[id]} d="M4 6h32v21H4z" />
        <path fill="#fff9e8" d="M4 6h32v2H4zM4 25h32v2H4z" />
        <path fill="#30212b" d="M4 16h32v1H4zM25 3h7v6h-7z" />
        <path fill="#ffc851" d="M15 29h10v2H15zM26 4h5v1h-5z" />
      </svg>
    </Sprite>
  )
}

export const sleighWidth = 144
const sleighBounds = { x: -sleighWidth / 2, y: -40, width: sleighWidth, height: 80 }

export function Sleigh({ green, frame }: { green: boolean; frame: number }) {
  return (
    <Sprite name={green ? 'sleigh-green' : 'sleigh-red'} {...sleighBounds} frame={frame}>
      <svg {...sleighBounds} viewBox="0 0 144 80" aria-hidden>
        <path fill="#30212b" d="M0 12h48v4h8v8h-8v32h8v8h-8v4H0zM48 36h16v8H48z" />
        <path fill="#b44532" d="M4 16h40v48H4z" />
        <path fill="#ffb039" d="M4 16h44v4H4zM4 60h44v4H4z" />
        <g transform="translate(4 20)"><Gift green={green} /></g>
        <Sprite name="reindeer" x={56} width={88} height={80} frame={frame}>
          <g transform="translate(56 0) scale(4)">
            <path fill="#30212b" d="M1 6h18v8H1zM14 1h2v18h-2zM10 2h8v2h-8zM10 16h8v2h-8z" />
            <path fill="#d78444" d="M2 7h16v6H2z" />
            <path fill="#ed3844" d="M11 7h2v6h-2zM18 9h3v2h-3z" />
          </g>
        </Sprite>
      </svg>
    </Sprite>
  )
}
