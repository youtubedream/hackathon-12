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

export function Letter({ green = false }) {
  return (
    <Sprite name={green ? 'letter-green' : 'letter-red'} width={56} height={40}>
      <svg viewBox="0 0 14 10" width="56" height="40" aria-hidden>
        <path fill="#30212b" d="M1 0h12v1h1v8h-1v1H1V9H0V1h1z" />
        <path fill="#fff6da" d="M1 1h12v8H1z" />
        <path fill="#efc98e" d="M1 8h12v1H1zM2 7h2v1H2zM10 7h2v1h-2z" />
        <path fill="#8a5342" d="M1 2h2v1H1zM3 3h2v1H3zM5 4h4v1H5zM9 3h2v1H9zM11 2h2v1h-2z" />
        <path fill={green ? '#096951' : '#b82839'} d="M5 4h4v3H5zM6 7h2v1H6z" />
        <path fill={green ? '#36d69b' : '#ff5953'} d="M6 4h2v2H6z" />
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

export function Icon({ name }: { name: 'console' | 'toy' | 'coin' | 'shield' | 'heart' | 'shop' }) {
  return (
    <svg className="pixel-icon" viewBox="0 0 16 16" width="24" height="24" aria-hidden>
      {name === 'console' && <>
        <path fill="#30212b" d="M2 3h12v2h1v3h1v6h-5v-2H5v2H0V8h1V5h1z" />
        <path fill="#8dcfff" d="M3 4h10v2h1v3h1v4h-3v-2H4v2H1V9h1V6h1z" />
        <path fill="#3867ad" d="M2 10h2v1H2v2H1v-3h1m10 0h3v3h-1v-2h-2zM5 10h6v1H5z" />
        <path fill="#30212b" d="M4 5h2v2h1v1H6v2H4V8H3V7h1z" />
        <path fill="#a32945" d="M11 6h2v2h-2z" /><path fill="#ef8e28" d="M9 8h2v2H9z" />
      </>}
      {name === 'toy' && <>
        <path fill="#30212b" d="M2 1h4v1h4V1h4v1h1v4h-2v3h1v2h1v4H9v-1H7v1H1v-4h1V9h1V6H1V2h1z" />
        <path fill="#d98534" d="M2 2h3v1h6V2h3v3h-2v4h-1v1h2v2h1v2h-4v-1H6v1H2v-2h1v-2h2V9H4V5H2z" />
        <path fill="#ffdfa0" d="M6 6h4v3H6zM6 10h4v3H6zM3 12h2v2H3zM11 12h2v2h-2z" />
        <path fill="#30212b" d="M5 5h1v2H5zM10 5h1v2h-1zM7 7h2v1H7z" />
        <path fill="#c22d39" d="M5 9h6v1H5z" />
      </>}
      {name === 'coin' && <>
        <path fill="#b45a25" d="M5 1h6v1h2v2h2v8h-2v2h-2v1H5v-1H3v-2H1V4h2V2h2z" />
        <path fill="#ffca3a" d="M5 1h6v1h2v2h1v7h-2v2H4v-2H2V4h1V2h2z" />
        <path fill="#fff59b" d="M5 2h6v1H5zM3 4h2v4H3zM7 4h2v7H7z" />
        <path fill="#db8019" d="M9 4h1v7H9z" />
      </>}
      {name === 'heart' && <>
        <path fill="#8b2539" d="M2 2h5v2h2V2h5v2h2v5h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V4h2z" />
        <path fill="#ff5353" d="M2 2h4v1h1v2h2V3h1V2h4v2h1v4h-2v2h-2v2H9v1H7v-1H5v-2H3V8H1V4h1z" />
        <path fill="#ffdbbb" d="M3 4h3v1H4v2H3z" />
      </>}
      {name === 'shield' && <>
        <path fill="#30212b" d="M7 0h2v1h3v1h3v7h-1v2h-2v2h-2v2H9v1H7v-1H6v-2H4v-2H2V9H1V2h3V1h3z" />
        <path fill="#8cdee9" d="M7 1h2v1h3v1h2v6h-1v1h-2v2H9v2H7v-2H5v-2H3V9H2V3h2V2h3z" />
        <path fill="#3470bb" d="M8 2h1v1h3v1h1v4h-1v2h-2v1H9v2H8z" />
        <path fill="#fff" d="M4 4h3v1H5v3H4z" />
      </>}
      {name === 'shop' && <>
        <path fill="#30212b" d="M2 2h12v2h1v2h1v3h-2v6H2V9H0V6h1V4h1z" />
        <path fill="#d88335" d="M3 8h10v6H3z" /><path fill="#30212b" d="M5 10h3v4H5z" />
        <path fill="#a7e4e7" d="M9 10h3v2H9z" />
        <path fill="#ed4b43" d="M3 3h10v1h1v2h1v2H1V6h1V4h1z" />
        <path fill="#fffad5" d="M5 3h2v5H4V6h1zM9 3h2v3h1v2H9z" />
      </>}
    </svg>
  )
}
