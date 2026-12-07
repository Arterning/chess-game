import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import "./practice.css"

type Step = { move: string; piece: string; capture?: string; check: boolean }
type Line = { depth: number; kind: "cp" | "mate"; score: number; steps: Step[] }
type Position = { board: string; history: string[]; legal: string[]; status: string; check: boolean; lines?: Line[]; candidate?: Line }
type Action = "state" | "play" | "hint" | "compare" | "undo" | "reply"
const names: Record<string, string> = { K: "帅", A: "仕", B: "相", N: "马", R: "车", C: "炮", P: "兵", k: "将", a: "士", b: "象", n: "马", r: "车", c: "炮", p: "卒" }
const files = "abcdefghi"
const square = (i: number) => files[i % 9] + (9 - Math.floor(i / 9))
const indexOf = (s: string) => (9 - Number(s[1])) * 9 + files.indexOf(s[0])
const red = (p: string) => p !== "." && p === p.toUpperCase()
const notation = (s: string) => s.slice(0, 2) + "–" + s.slice(2)
const request = (action: Action, history: string[], move = "", signal?: AbortSignal) =>
  api<Position>("/api/practice", { method: "POST", body: JSON.stringify({ action, history, move }), signal })

function compare(best: Line, other: Line) {
  if (best.steps[0]?.move === other.steps[0]?.move) return "这一步是引擎首选。"
  if (best.kind !== "cp" || other.kind !== "cp") return "评分涉及杀棋。点选变化中的着法，查看双方应对。"
  const gap = best.score - other.score
  if (Math.abs(gap) < 25) return "当前深度下两步评分接近。"
  if (gap < 0) return "单独搜索时，你选的走法评分更高。可以回放两条路线比较。"
  return "这一步的红方评分低 " + gap + "。回放黑方第一着，查看对手的应对。"
}

export function HomePage() {
  const [game, setGame] = useState<Position>()
  const [selected, setSelected] = useState("")
  const [analyzingMove, setAnalyzingMove] = useState(false)
  const [preview, setPreview] = useState<{ line: Line; count: number }>()
  const [pending, setPending] = useState<Action | "">("state")
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    request("state", [], "", controller.signal).then(setGame)
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setPending("") })
    return () => controller.abort()
  }, [])

  async function act(action: Action, history = game?.history ?? [], move = "") {
    setPending(action)
    setError("")
    try {
      setGame(await request(action, history, move))
      setPreview(undefined)
      if (action !== "hint") {
        setSelected("")
        setAnalyzingMove(false)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "请求失败")
    } finally {
      setPending("")
    }
  }

  const board = game?.board.split("") ?? []
  for (const step of preview?.line.steps.slice(0, preview.count) ?? []) {
    const from = indexOf(step.move.slice(0, 2))
    board[indexOf(step.move.slice(2))] = board[from]
    board[from] = "."
  }
  const blackTurn = (game?.history.length ?? 0) % 2 !== 0
  const playable = game?.status === "playing" && !blackTurn
  const last = preview ? preview.line.steps[preview.count - 1]?.move : game?.history.at(-1)
  const hint = game?.lines?.[0]?.steps[0]?.move
  const status = !game ? "等待棋盘" : pending === "play" || pending === "reply" ? "Pikafish 正在应棋" :
    game.status === "red-win" ? "红方胜" : game.status === "black-win" ? "黑方胜" :
    game.status === "engine-ended" ? "引擎结束对局" : (blackTurn ? "黑方走棋" : "红方走棋") + (game.check ? " · 被将军" : "")

  return (
    <main className="practice">
      <header className="practice-heading">
        <div><h1>象棋练习</h1><p>你执红，Pikafish 执黑。</p></div>
        <Button variant="outline" disabled={!!pending} onClick={() => void act("state", [])}>{game ? "重新开局" : "加载棋盘"}</Button>
      </header>
      <div className="practice-layout">
        <section aria-label="象棋棋盘">
          <div className="practice-status" aria-live="polite">
            <strong>{preview ? "分析回放 · 第 " + preview.count + " 着" : status}</strong>
            {preview && <Button size="sm" variant="outline" onClick={() => setPreview(undefined)}>回到实战</Button>}
          </div>
          <div className="xiangqi-board">
            <div className="xiangqi-grid" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => <i key={i} className="rank-line" style={{ top: (i / 9 * 100) + "%" }} />)}
              {Array.from({ length: 9 }, (_, i) => <i key={i} className={"file-line" + (i === 0 || i === 8 ? " full-file" : "")} style={{ left: (i / 8 * 100) + "%" }} />)}
              <i className="palace palace-top" /><i className="palace palace-bottom" />
              <div className="river"><span>楚 河</span><span>汉 界</span></div>
            </div>
            {board.map((piece, i) => {
              const coord = square(i)
              const legal = !preview && selected && game?.legal.includes(selected + coord)
              return <button key={coord} type="button" className="board-point"
                style={{ left: (5 + i % 9 * 11.25) + "%", top: (5 + Math.floor(i / 9) * 10) + "%" }}
                aria-label={coord + (piece === "." ? " 空位" : " " + (red(piece) ? "红" : "黑") + names[piece])}
                aria-pressed={!preview && coord === selected}
                disabled={!playable || !!preview || !!pending}
                data-legal={!!legal}
                data-last={coord === last?.slice(0, 2) || coord === last?.slice(2)}
                data-hint={!preview && (coord === hint?.slice(0, 2) || coord === hint?.slice(2))}
                onClick={() => {
                  if (red(piece)) {
                    setSelected(coord === selected ? "" : coord)
                  } else if (legal) {
                    void act(analyzingMove ? "compare" : "play", game?.history, selected + coord)
                  }
                }}>
                {piece === "." ? legal && <span className="legal-point" /> :
                  <span className={"xiangqi-piece" + (red(piece) ? " red-piece" : "")}>{names[piece]}</span>}
              </button>
            })}
          </div>
          <div className="board-files" aria-hidden="true">{[...files].map((file) => <span key={file}>{file}</span>)}</div>
        </section>
        <aside className="practice-panel">
          <h2>练习助手</h2>
          <p>{blackTurn ? "轮到 Pikafish 应棋。" : analyzingMove ? "选棋子和落点，查看这步的分析。" : "先选红方棋子，再点落点走棋。"}</p>
          <div className="practice-actions">
            {blackTurn && game?.status === "playing" && <Button disabled={!!pending} onClick={() => void act("reply")}>让 Pikafish 应棋</Button>}
            <Button variant="outline" disabled={!playable || !!pending || !!preview} onClick={() => void act("hint")}>提示</Button>
            <Button variant={analyzingMove ? "default" : "outline"} aria-pressed={analyzingMove} disabled={!playable || !!pending || !!preview} onClick={() => setAnalyzingMove(!analyzingMove)}>{analyzingMove ? "取消分析" : "分析这步"}</Button>
            <Button variant="outline" disabled={!game?.history.length || !!pending} onClick={() => void act("undo")}>悔棋</Button>
          </div>
          {(pending === "hint" || pending === "compare") && <p role="status">Pikafish 正在分析…</p>}
          {error && <p className="practice-error" role="alert">{error}</p>}
          {game?.lines?.length ? (
            <section className="analysis-lines">
              <h3>引擎分析</h3>
              <p>深度 {game.lines[0].depth} · 红方视角</p>
              {game.candidate && <>
                <p>{compare(game.lines[0], game.candidate)}</p>
                <Variation line={game.candidate} title={"候选 " + (game.candidate.steps[0] ? notation(game.candidate.steps[0].move) : "")} onPreview={setPreview} />
              </>}
              {game.lines.map((line, i) => <Variation key={i} line={line} title={i ? "备选 " + i : "推荐走法"} onPreview={setPreview} />)}
            </section>
          ) : null}
          <section className="practice-history">
            <h3>走子记录</h3>
            {game?.history.length ? <ol>{game.history.map((move, i) => <li key={i}>{i + 1}. {i % 2 ? "黑" : "红"} {notation(move)}</li>)}</ol> : <p>开局后在这里查看走法。</p>}
          </section>
        </aside>
      </div>
    </main>
  )
}

function Variation({ line, title, onPreview }: { line: Line; title: string; onPreview: (p: { line: Line; count: number }) => void }) {
  const score = line.kind === "mate" ? (line.score > 0 ? "红方有杀 · " : "黑方有杀 · ") + Math.abs(line.score) :
    (line.score > 0 ? "+" : "") + line.score
  const events = line.steps.slice(0, 6).flatMap((step, i) => {
    if (!step.capture && !step.check) return []
    const action = step.capture ? "吃" + names[step.capture] + (step.check ? "并将军" : "") : "将军"
    return ["第 " + (i + 1) + " 着，" + (i % 2 ? "黑方" : "红方") + names[step.piece] + action]
  })
  return (
    <article className="variation">
      <div><strong>{title}</strong><span>{score}</span></div>
      {events.length > 0 && <p>{events.slice(0, 2).join("。")}。</p>}
      <ol aria-label={title + "的后续变化"}>
        {line.steps.slice(0, 8).map((step, i) => <li key={i}><button type="button" onClick={() => onPreview({ line, count: i + 1 })}>{names[step.piece]} {notation(step.move)}{step.check ? " +" : ""}</button></li>)}
      </ol>
    </article>
  )
}
