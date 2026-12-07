import type { CSSProperties } from "react"

export const names: Record<string, string> = { K: "帅", A: "仕", B: "相", N: "马", R: "车", C: "炮", P: "兵", k: "将", a: "士", b: "象", n: "马", r: "车", c: "炮", p: "卒" }
export const files = "abcdefghi"
export const square = (i: number) => files[i % 9] + (9 - Math.floor(i / 9))
export const indexOf = (s: string) => (9 - Number(s[1])) * 9 + files.indexOf(s[0])
export const red = (p: string) => p !== "." && p === p.toUpperCase()
export const pieceMoveDuration = 680
export const boardPoint = (i: number) => ({ left: (5 + i % 9 * 11.25) + "%", top: (5 + Math.floor(i / 9) * 10) + "%" })
export const notation = (s: string) => s.slice(0, 2) + "–" + s.slice(2)

export function BoardGrid() {
  return (
    <div className="xiangqi-grid" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => <i key={i} className="rank-line" style={{ top: (i / 9 * 100) + "%" }} />)}
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={"file-line" + (i === 0 || i === 8 ? " full-file" : "")} style={{ left: (i / 8 * 100) + "%" }} />)}
      <i className="palace palace-top" /><i className="palace palace-bottom" />
      <div className="river"><span>楚 河</span><span>汉 界</span></div>
    </div>
  )
}

export function MovingPiece({ move, piece, moving, flipped = false }: { move: string; piece: string; moving: boolean; flipped?: boolean }) {
  const originIndex = indexOf(move.slice(0, 2))
  const from = boardPoint(flipped ? 89 - originIndex : originIndex)
  const destinationIndex = indexOf(move.slice(2))
  const to = boardPoint(flipped ? 89 - destinationIndex : destinationIndex)
  const style = {
    ...to,
    "--move-from-x": from.left,
    "--move-from-y": from.top,
    "--move-duration": pieceMoveDuration + "ms",
  } as CSSProperties
  return (
    <span className="board-point animated-piece" data-side={red(piece) ? "red" : "black"} data-moving={moving} style={style} aria-hidden="true">
      <span className="piece-glow" />
      <span className={"xiangqi-piece" + (red(piece) ? " red-piece" : "")}>{names[piece]}</span>
      <span className="piece-orbit" />
    </span>
  )
}

