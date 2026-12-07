import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import "./practice.css"

type Step = { move: string; piece: string; capture?: string; check: boolean }
type Evaluation = { depth: number; kind: "cp" | "mate"; score: number }
type Line = Evaluation & { steps: Step[] }
type Position = { board: string; history: string[]; legal: string[]; status: string; check: boolean; lines?: Line[]; candidate?: Line; evaluation?: Evaluation }
type Action = "state" | "play" | "hint" | "compare" | "undo" | "evaluate"
const names: Record<string, string> = { K: "帅", A: "仕", B: "相", N: "马", R: "车", C: "炮", P: "兵", k: "将", a: "士", b: "象", n: "马", r: "车", c: "炮", p: "卒" }
const files = "abcdefghi"
const square = (i: number) => files[i % 9] + (9 - Math.floor(i / 9))
const indexOf = (s: string) => (9 - Number(s[1])) * 9 + files.indexOf(s[0])
const red = (p: string) => p !== "." && p === p.toUpperCase()
const pieceMoveDuration = 680
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const boardPoint = (i: number) => ({ left: (5 + i % 9 * 11.25) + "%", top: (5 + Math.floor(i / 9) * 10) + "%" })
const notation = (s: string) => s.slice(0, 2) + "–" + s.slice(2)
const request = (action: Action, history: string[], move = "", signal?: AbortSignal) =>
  api<Position>("/api/practice", { method: "POST", body: JSON.stringify({ action, history, move }), signal })

const practiceStorageKey = "xiangqi.practice.v1"

function loadPractice(): { history: string[]; engineEnded?: boolean } {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(practiceStorageKey) ?? "null")
    if (typeof stored === "object" && stored !== null && "history" in stored &&
      Array.isArray(stored.history) && stored.history.length <= 1000 &&
      stored.history.every((move: unknown) => typeof move === "string" && /^[a-i][0-9][a-i][0-9]$/.test(move))) {
      return { history: stored.history, engineEnded: "engineEnded" in stored && stored.engineEnded === true }
    }
  } catch {
    // Storage may be unavailable or contain invalid data.
  }
  return { history: [] }
}

function restorePractice(signal?: AbortSignal) {
  const saved = loadPractice()
  return request("state", saved.history, "", signal).then((position) =>
    saved.engineEnded && position.status === "playing" ? { ...position, status: "engine-ended", legal: [] } : position,
  )
}

function savePractice(position: Position) {
  try {
    window.localStorage.setItem(practiceStorageKey, JSON.stringify({
      history: position.history,
      engineEnded: position.status === "engine-ended",
    }))
  } catch {
    // Play can continue when the browser blocks local storage.
  }
}

function compare(best: Line, other: Line) {
  if (best.steps[0]?.move === other.steps[0]?.move) return "这一步是引擎首选。"
  if (best.kind !== "cp" || other.kind !== "cp") return "评分涉及杀棋。点选变化中的着法，查看双方应对。"
  const gap = best.score - other.score
  if (Math.abs(gap) < 25) return "当前深度下两步评分接近。"
  if (gap < 0) return "单独搜索时，你选的走法评分更高。可以回放两条路线比较。"
  return "这一步的红方评分低 " + gap + "。回放黑方第一着，查看对手的应对。"
}

export function HomePage() {
  const boardRef = useRef<HTMLElement>(null)
  const [game, setGame] = useState<Position>()
  const [selected, setSelected] = useState("")
  const [analyzingMove, setAnalyzingMove] = useState(false)
  const [preview, setPreview] = useState<{ line: Line; count: number }>()
  const [pending, setPending] = useState<Action | "">("state")
  const [error, setError] = useState("")
  const [playerMove, setPlayerMove] = useState("")
  const [playerEffect, setPlayerEffect] = useState<{ move: string; piece: string }>()
  const [robotMove, setRobotMove] = useState<{ move: string; piece: string }>()

  useEffect(() => {
    const controller = new AbortController()
    restorePractice(controller.signal).then((position) => {
      if (!controller.signal.aborted) setGame(position)
    })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setPending("") })
    return () => controller.abort()
  }, [])

  async function act(action: Action, history = game?.history ?? [], move = "") {
    setPending(action)
    setError("")
    if (action === "play") {
      if (game) setPlayerEffect({ move, piece: game.board[indexOf(move.slice(0, 2))] })
      setPlayerMove(move)
      setRobotMove(undefined)
    }
    const startedAt = performance.now()
    const moveDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : pieceMoveDuration
    try {
      const next = await (action === "state" && !game ? restorePractice() : request(action, history, move))
      if (action === "play" || action === "undo" || action === "state") savePractice(next)
      if (action === "play" && next.history.length === history.length + 2) {
        const reply = next.history[history.length + 1]
        const piece = next.board[indexOf(reply.slice(2))]
        const replyDelay = moveDuration ? moveDuration + 220 : 420
        await wait(Math.max(0, replyDelay - (performance.now() - startedAt)))
        setRobotMove({ move: reply, piece })
        if (moveDuration) await wait(moveDuration)
      } else if (action === "play" && moveDuration) {
        await wait(Math.max(0, moveDuration - (performance.now() - startedAt)))
      } else if (action === "undo" || action === "state") {
        setPlayerEffect(undefined)
        setRobotMove(undefined)
      }
      setGame(next)
      setPreview(undefined)
      if (action !== "hint") {
        setSelected("")
        setAnalyzingMove(false)
      }
    } catch (error) {
      if (action === "play") setPlayerEffect(undefined)
      setError(error instanceof Error ? error.message : "请求失败")
    } finally {
      setPlayerMove("")
      setPending("")
    }
  }

  function continuePlaying() {
    setPreview(undefined)
    setAnalyzingMove(false)
    setSelected("")
    setGame((position) => position ? { ...position, lines: undefined, candidate: undefined } : position)
    boardRef.current?.focus()
  }

  const board = game?.board.split("") ?? []
  const visualMoves = preview?.line.steps.slice(0, preview.count).map((step) => step.move) ?? (playerMove ? [playerMove] : [])
  for (const move of visualMoves) {
    const from = indexOf(move.slice(0, 2))
    board[indexOf(move.slice(2))] = board[from]
    board[from] = "."
  }
  const blackTurn = (game?.history.length ?? 0) % 2 !== 0
  const playable = game?.status === "playing" && !blackTurn
  const last = preview ? preview.line.steps[preview.count - 1]?.move : playerMove || game?.history.at(-1)
  const hint = playerMove ? undefined : game?.lines?.[0]?.steps[0]?.move
  const playerDestination = playerEffect?.move.slice(2)
  const showPlayerEffect = !preview && playerEffect && playerDestination && board[indexOf(playerDestination)] === playerEffect.piece
  const robotSquare = !preview && robotMove ? (playerMove ? robotMove.move.slice(0, 2) : robotMove.move.slice(2)) : ""
  const status = !game ? "等待棋盘" : pending === "play" ? "Pikafish 正在应棋" :
    game.status === "red-win" ? "红方胜" : game.status === "black-win" ? "黑方胜" :
    game.status === "engine-ended" ? "引擎结束对局" : (blackTurn ? "黑方走棋" : "红方走棋") + (game.check ? " · 被将军" : "")

  return (
    <main className="practice">
      <header className="practice-heading">
        <div><h1>象棋练习</h1><p>你执红，Pikafish 执黑。</p></div>
        <Button variant="outline" disabled={!!pending} onClick={() => void act("state", [])}>{game ? "重新开局" : "加载棋盘"}</Button>
      </header>
      <div className="practice-layout">
        <section ref={boardRef} tabIndex={-1} aria-label="象棋棋盘">
          <div className="practice-status" aria-live="polite">
            <strong>{preview ? "分析回放 · 第 " + preview.count + " 着" : status}</strong>
            {preview && <Button size="sm" variant="outline" onClick={() => setPreview(undefined)}>退出回放</Button>}
          </div>
          <div className="xiangqi-board">
            <div className="xiangqi-grid" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => <i key={i} className="rank-line" style={{ top: (i / 9 * 100) + "%" }} />)}
              {Array.from({ length: 9 }, (_, i) => <i key={i} className={"file-line" + (i === 0 || i === 8 ? " full-file" : "")} style={{ left: (i / 8 * 100) + "%" }} />)}
              <i className="palace palace-top" /><i className="palace palace-bottom" />
              <div className="river"><span>楚 河</span><span>汉 界</span></div>
            </div>
            {!preview && hint && <HintArrow move={hint} destinationOccupied={board[indexOf(hint.slice(2))] !== "."} />}
            {board.map((piece, i) => {
              const coord = square(i)
              const legal = !pending && !preview && selected && game?.legal.includes(selected + coord)
              return <button key={coord} type="button" className="board-point"
                style={boardPoint(i)}
                aria-label={coord + (piece === "." ? " 空位" : " " + (red(piece) ? "红" : "黑") + names[piece]) + (!preview && coord === hint?.slice(0, 2) ? "，推荐起点" : !preview && coord === hint?.slice(2) ? "，推荐落点" : "")}
                aria-pressed={!playerMove && !preview && coord === selected}
                disabled={!playable || !!preview || !!pending}
                data-legal={!!legal}
                data-last={coord === last?.slice(0, 2) || coord === last?.slice(2)}
                data-hint={!preview && (coord === hint?.slice(0, 2) ? "origin" : coord === hint?.slice(2) ? "destination" : undefined)}
                onClick={() => {
                  if (red(piece)) {
                    setSelected(coord === selected ? "" : coord)
                  } else if (legal) {
                    void act(analyzingMove ? "compare" : "play", game?.history, selected + coord)
                  }
                }}>
                {piece === "." ? legal && <span className="legal-point" /> :
                  <span className={"xiangqi-piece" + (red(piece) ? " red-piece" : "")} style={coord === robotSquare || (showPlayerEffect && coord === playerDestination) ? { visibility: "hidden" } : undefined}>{names[piece]}</span>}
              </button>
            })}
            {showPlayerEffect && <MovingPiece key={playerEffect.move} {...playerEffect} moving={!!playerMove} />}
            {!preview && robotMove && <MovingPiece key={robotMove.move + ":" + (playerMove || game?.history.at(-2))} {...robotMove} moving={!!playerMove} />}
          </div>
          <div className="board-files" aria-hidden="true">{[...files].map((file) => <span key={file}>{file}</span>)}</div>
        </section>
        <aside className="practice-panel">
          <h2>练习助手</h2>
          <p>{analyzingMove ? "选棋子和落点，查看这步的分析。" : "先选红方棋子，再点落点走棋。"}</p>
          <div className="practice-actions">
            <Button variant="outline" disabled={!playable || !!pending || !!preview} onClick={() => void act("hint")}>提示</Button>
            <Button variant={analyzingMove ? "default" : "outline"} aria-pressed={analyzingMove} disabled={!playable || !!pending || !!preview} onClick={() => setAnalyzingMove(!analyzingMove)}>{analyzingMove ? "取消分析" : "分析这步"}</Button>
            <Button variant="outline" disabled={!game?.history.length || !!pending} onClick={() => void act("undo")}>悔棋</Button>
          </div>
          <PositionEvaluation key={game?.history.join(" ") + ":" + game?.status}
            historyKey={game?.history.join(" ") ?? ""} status={game?.status} previewing={!!preview} />
          {(pending === "hint" || pending === "compare") && <p role="status">Pikafish 正在分析…</p>}
          {error && <p className="practice-error" role="alert">{error}</p>}
          {!playerMove && game?.lines?.length ? (
            <section className="analysis-lines">
              <div className="analysis-heading">
                <h3>引擎分析</h3>
                <Button type="button" size="sm" disabled={!!pending} onClick={continuePlaying}>继续下棋</Button>
              </div>
              <p>深度 {game.lines[0].depth} · 红方视角</p>
              {game.candidate && <>
                <p>{compare(game.lines[0], game.candidate)}</p>
                <Variation line={game.candidate} title={"候选 " + (game.candidate.steps[0] ? notation(game.candidate.steps[0].move) : "")} onPreview={setPreview} />
              </>}
              {game.lines.map((line, i) => <Variation key={i} line={line} title={i ? "备选 " + i : "推荐走法"} onPreview={setPreview} />)}
            </section>
          ) : null}

        </aside>
      </div>
    </main>
  )
}

function MovingPiece({ move, piece, moving }: { move: string; piece: string; moving: boolean }) {
  const from = boardPoint(indexOf(move.slice(0, 2)))
  const to = boardPoint(indexOf(move.slice(2)))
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

function HintArrow({ move, destinationOccupied }: { move: string; destinationOccupied: boolean }) {
  const from = indexOf(move.slice(0, 2))
  const to = indexOf(move.slice(2))
  // Use board-height units on both axes so the arrow matches the rendered grid.
  const dx = (to % 9 - from % 9) * 10.125
  const dy = (Math.floor(to / 9) - Math.floor(from / 9)) * 10
  const distance = Math.hypot(dx, dy)
  const startInset = 4.5
  const endInset = destinationOccupied ? 4 : 0
  return (
    <span className="hint-arrow" aria-hidden="true" style={{
      left: (5 + from % 9 * 11.25 + startInset * dx / distance / .9) + "%",
      top: (5 + Math.floor(from / 9) * 10 + startInset * dy / distance) + "%",
      width: ((distance - startInset - endInset) / .9) + "%",
      rotate: Math.atan2(dy, dx) + "rad",
    }} />
  )
}

function PositionEvaluation({ historyKey, status, previewing }: { historyKey: string; status?: string; previewing: boolean }) {
  const [evaluation, setEvaluation] = useState<Evaluation>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (status !== "playing") return
    const controller = new AbortController()
    request("evaluate", historyKey ? historyKey.split(" ") : [], "", controller.signal)
      .then((result) => { if (!controller.signal.aborted) setEvaluation(result.evaluation) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [historyKey, status])

  let summary = "等待棋局"
  if (status === "red-win") summary = "红方胜"
  else if (status === "black-win") summary = "黑方胜"
  else if (status === "engine-ended") summary = "引擎结束对局"
  else if (failed) summary = "暂时无法获取估分"
  else if (evaluation) {
    const side = evaluation.score > 0 ? "红方" : "黑方"
    summary = evaluation.kind === "mate" ? side + "有杀" :
      Math.abs(evaluation.score) < 25 ? "局势接近均势" : side + "占优"
  } else if (status === "playing") summary = "Pikafish 正在评估…"

  return (
    <section className="position-evaluation" aria-live="polite">
      <h3>{previewing ? "实战态势" : "当前态势"}</h3>
      <strong>{summary}</strong>
      {evaluation && <p>{evaluation.kind === "mate"
        ? "杀棋距离 " + Math.abs(evaluation.score) + " 步"
        : "红方估分 " + (evaluation.score > 0 ? "+" : "") + evaluation.score} · 深度 {evaluation.depth}</p>}
    </section>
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
