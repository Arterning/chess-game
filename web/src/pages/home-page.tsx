import { useEffect, useRef, useState } from "react"
import { BoardGrid, MovingPiece, boardPoint, files, indexOf, names, notation, pieceMoveDuration, red, square } from "@/components/xiangqi-board"
import { Link } from "react-router"
import { difficultyLabels, loadMatch, loadReplay, matchStatus, updateMatch, type MatchDetail, type MatchReplay } from "@/lib/matches"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import "./practice.css"

type Step = { move: string; piece: string; capture?: string; check: boolean }
type Evaluation = { depth: number; kind: "cp" | "mate"; score: number }
type Line = Evaluation & { steps: Step[] }
type Position = { board: string; history: string[]; legal: string[]; status: string; check: boolean; lines?: Line[]; candidate?: Line; evaluation?: Evaluation }
type Action = "state" | "play" | "hint" | "compare" | "undo" | "evaluate" | "resign" | "local-play" | "local-undo" | "reply"
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const request = (action: Action, history: string[], move = "", signal?: AbortSignal) =>
  api<Position>("/api/practice", { method: "POST", body: JSON.stringify({ action, history, move }), signal })

type PracticeMode = "local" | "tutor"
const practiceModeKey = "xiangqi.practice.mode"

function readPracticeMode(): PracticeMode {
  try { return window.localStorage.getItem(practiceModeKey) === "local" ? "local" : "tutor" }
  catch { return "tutor" }
}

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
  return "这一步的当前方评分低 " + gap + "。回放黑方第一着，查看对手的应对。"
}

export function HomePage({ matchId, startInReplay = false }: { matchId?: string; startInReplay?: boolean }) {
  const [mode, setMode] = useState(readPracticeMode)
  const actionRef = useRef<AbortController>(null)
  const local = !matchId && mode === "local"
  const [match, setMatch] = useState<MatchDetail<Position>>()
  const [archive, setArchive] = useState<(MatchReplay & { index: number; branch: number })>()
  const [loadingReplay, setLoadingReplay] = useState(false)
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
    const load = matchId ? loadMatch<Position>(matchId, controller.signal).then((loaded) => {
      if (!controller.signal.aborted) setMatch(loaded)
      return loaded.position
    }) : restorePractice(controller.signal)
    load.then(async (position) => {
      if (controller.signal.aborted) return
      setGame(position)
      if (matchId && startInReplay) {
        const replay = await loadReplay(matchId, 0, controller.signal)
        if (!controller.signal.aborted) setArchive({ ...replay, branch: 0, index: 0 })
      }
    })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setPending("") })
    return () => controller.abort()
  }, [matchId, startInReplay])

  useEffect(() => () => actionRef.current?.abort(), [])

  function changeMode(next: PracticeMode) {
    if (pending && pending !== "reply") return
    if (pending === "reply") {
      actionRef.current?.abort()
      setRobotMove(undefined)
      setPending("")
    }
    setMode(next)
    try { window.localStorage.setItem(practiceModeKey, next) } catch { /* Storage is optional. */ }
    continuePlaying()
    setError("")
  }

  async function act(action: Action, history = game?.history ?? [], move = "") {
    const controller = new AbortController()
    actionRef.current = controller
    setPending(action)
    setError("")
    if (action === "play" || action === "local-play") {
      if (game) setPlayerEffect({ move, piece: game.board[indexOf(move.slice(0, 2))] })
      setPlayerMove(move)
      setRobotMove(undefined)
    }
    if (action === "reply") setRobotMove(undefined)
    let autoReplyHistory: string[] | undefined
    const startedAt = performance.now()
    const moveDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : pieceMoveDuration
    try {
      const savedAction = action === "play" || action === "undo" || action === "resign"
      const nextMatch = matchId && match && savedAction ? await updateMatch<Position>(matchId, match.version, action, move) : undefined
      if (nextMatch) setMatch(nextMatch)
      const next = nextMatch?.position ?? await (action === "state" && !game ? restorePractice(controller.signal) : request(action, history, move, controller.signal))
      if (controller.signal.aborted) return
      if (!matchId && action !== "hint" && action !== "compare" && action !== "reply") savePractice(next)
      if (action === "reply" && next.history.length > history.length) {
        const reply = next.history[history.length]
        const piece = next.board[indexOf(reply.slice(2))]
        setRobotMove({ move: reply, piece })
        if (moveDuration) await wait(moveDuration)
      }
      if (action === "play" && next.history.length === history.length + 2) {
        const reply = next.history[history.length + 1]
        const piece = next.board[indexOf(reply.slice(2))]
        const replyDelay = moveDuration ? moveDuration + 220 : 420
        await wait(Math.max(0, replyDelay - (performance.now() - startedAt)))
        setRobotMove({ move: reply, piece })
        if (moveDuration) await wait(moveDuration)
      } else if ((action === "play" || action === "local-play") && moveDuration) {
        await wait(Math.max(0, moveDuration - (performance.now() - startedAt)))
      } else if (action === "undo" || action === "local-undo" || action === "state" || action === "resign") {
        setPlayerEffect(undefined)
        setRobotMove(undefined)
      }
      if (controller.signal.aborted) return
      if (action === "reply") savePractice(next)
      setGame(next)
      if (next.status === "playing" && next.history.length % 2 !== 0) autoReplyHistory = next.history
      setPreview(undefined)
      if (action !== "hint") {
        setSelected("")
        setAnalyzingMove(false)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      if (action === "play" || action === "local-play") setPlayerEffect(undefined)
      setError(error instanceof Error ? error.message : "请求失败")
    } finally {
      if (!controller.signal.aborted) {
        setPlayerMove("")
        setPending("")
      }
    }
    if (!controller.signal.aborted && action === "local-play" && !local && autoReplyHistory) {
      await act("reply", autoReplyHistory)
    }
  }

  async function openReplay(branch = 0) {
    if (!matchId) return
    setLoadingReplay(true)
    setError("")
    try {
      const replay = await loadReplay(matchId, branch)
      setPreview(undefined)
      setSelected("")
      setAnalyzingMove(false)
      setArchive({ ...replay, branch, index: 0 })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法读取棋谱")
    } finally {
      setLoadingReplay(false)
    }
  }

  function continuePlaying() {
    setPreview(undefined)
    setAnalyzingMove(false)
    setSelected("")
    setGame((position) => position ? { ...position, lines: undefined, candidate: undefined } : position)
    boardRef.current?.focus()
  }

  const board = (archive?.boards[archive.index] ?? game?.board)?.split("") ?? []
  const visualMoves = preview?.line.steps.slice(0, preview.count).map((step) => step.move) ?? (playerMove ? [playerMove] : [])
  for (const move of visualMoves) {
    const from = indexOf(move.slice(0, 2))
    board[indexOf(move.slice(2))] = board[from]
    board[from] = "."
  }
  const blackTurn = (game?.history.length ?? 0) % 2 !== 0
  const humanRecord = match?.difficulty === "human"
  const playable = !humanRecord && game?.status === "playing" && (!blackTurn || local) && !archive && !loadingReplay
  const last = archive ? archive.moves[archive.index - 1] : preview ? preview.line.steps[preview.count - 1]?.move : playerMove || game?.history.at(-1)
  const hint = playerMove || archive ? undefined : game?.lines?.[0]?.steps[0]?.move
  const playerDestination = playerEffect?.move.slice(2)
  const showPlayerEffect = !archive && !preview && playerEffect && playerDestination && board[indexOf(playerDestination)] === playerEffect.piece
  const robotSquare = !archive && !preview && robotMove ? (playerMove || pending === "reply" ? robotMove.move.slice(0, 2) : robotMove.move.slice(2)) : ""
  const status = !game ? "等待棋盘" : pending === "play" || pending === "reply" ? "Pikafish 正在应棋" :
    game.status === "black-resigned" ? "黑方投降 · 红方胜" : game.status === "resigned" ? "红方投降 · 黑方胜" : game.status === "red-win" ? "红方胜" : game.status === "black-win" ? "黑方胜" :
    game.status === "engine-ended" ? "引擎结束对局" : (blackTurn ? "黑方走棋" : "红方走棋") + (game.check ? " · 被将军" : "")

  return (
    <main className="practice">
      <header className="practice-heading">
        <div><h1>{matchId ? "象棋对弈" : "象棋练习"}</h1><p>{match?.difficulty === "human" ? "真人对弈棋谱" : <>{local ? "红黑双方在同一棋盘轮流走棋。" : "你执红，Pikafish 执黑。"}{match && " 难度 · " + difficultyLabels[match.difficulty]}</>}</p></div>
        {matchId ? <Link to="/matches" className="match-link">对弈列表</Link> :
          <Button variant="outline" disabled={!!pending} onClick={() => void act("state", [])}>{game ? "重新开局" : "加载棋盘"}</Button>}
      </header>
      <div className="practice-layout">
        <section ref={boardRef} tabIndex={-1} aria-label="象棋棋盘">
          <div className="practice-status" aria-live="polite">
            <strong>{archive ? "棋谱回放 · " + archive.index + " / " + archive.moves.length + " 着" : preview ? "分析回放 · 第 " + preview.count + " 着" : status}</strong>
            {preview && <Button size="sm" variant="outline" onClick={() => setPreview(undefined)}>退出回放</Button>}
          </div>
          <div className="xiangqi-board">
            <BoardGrid />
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
                  if (piece !== "." && red(piece) !== blackTurn) {
                    setSelected(coord === selected ? "" : coord)
                  } else if (legal) {
                    void act(analyzingMove ? "compare" : matchId ? "play" : "local-play", game?.history, selected + coord)
                  }
                }}>
                {piece === "." ? legal && <span className="legal-point" /> :
                  <span className={"xiangqi-piece" + (red(piece) ? " red-piece" : "")} style={coord === robotSquare || (showPlayerEffect && coord === playerDestination) ? { visibility: "hidden" } : undefined}>{names[piece]}</span>}
              </button>
            })}
            {showPlayerEffect && <MovingPiece key={playerEffect.move} {...playerEffect} moving={!!playerMove} />}
            {!archive && !preview && robotMove && <MovingPiece key={robotMove.move} {...robotMove} moving={!!playerMove || pending === "reply"} />}
          </div>
          <div className="board-files" aria-hidden="true">{[...files].map((file) => <span key={file}>{file}</span>)}</div>
        </section>
        <aside className="practice-panel">
          <h2>练习助手</h2>
          {!matchId && <fieldset className="match-difficulty" disabled={!!pending && pending !== "reply"}>
            <legend>练习模式</legend>
            <label><input type="radio" name="practice-mode" checked={mode === "local"} onChange={() => changeMode("local")} />本地双人</label>
            <label><input type="radio" name="practice-mode" checked={mode === "tutor"} onChange={() => changeMode("tutor")} />和助教下</label>
          </fieldset>}
          {!archive && !humanRecord && game?.status === "playing" && <p>{analyzingMove ? "选棋子和落点，查看这步的分析。" : blackTurn && !local ? "轮到助教走棋。" : "先选当前方棋子，再点落点走棋。"}</p>}
          {archive ? (
            <section className="match-replay">
              <h3>棋谱回放</h3>
              {!!match?.branchCount && <label>棋谱
                <select disabled={loadingReplay} value={archive.branch} onChange={(event) => void openReplay(Number(event.target.value))}>
                  <option value={0}>当前棋谱</option>
                  {Array.from({ length: match.branchCount }, (_, index) => <option key={index} value={index + 1}>悔棋前棋谱 {index + 1}</option>)}
                </select>
              </label>}
              <input aria-label="回放进度" type="range" min={0} max={archive.moves.length} value={archive.index}
                disabled={loadingReplay || !archive.moves.length}
                onChange={(event) => setArchive({ ...archive, index: Number(event.target.value) })} />
              <div className="practice-actions">
                <Button variant="outline" disabled={loadingReplay || archive.index === 0} onClick={() => setArchive({ ...archive, index: archive.index - 1 })}>上一着</Button>
                <Button variant="outline" disabled={loadingReplay || archive.index === archive.moves.length} onClick={() => setArchive({ ...archive, index: archive.index + 1 })}>下一着</Button>
                {match?.difficulty === "human" ? <Link to="/matches" className="match-link">退出棋谱</Link> : <Button variant="outline" disabled={loadingReplay} onClick={() => setArchive(undefined)}>退出棋谱</Button>}
              </div>
              <p>{archive.index ? (archive.index % 2 ? "红方 " : "黑方 ") + notation(archive.moves[archive.index - 1]) : "初始局面"}</p>
            </section>
          ) : humanRecord ? <Button variant="outline" disabled={!!pending || loadingReplay} onClick={() => void openReplay()}>棋谱回放</Button> : <div className="practice-actions">
            <Button variant="outline" disabled={!playable || !!pending || !!preview} onClick={() => void act("hint")}>提示</Button>
            <Button variant={analyzingMove ? "default" : "outline"} aria-pressed={analyzingMove} disabled={!playable || !!pending || !!preview} onClick={() => setAnalyzingMove(!analyzingMove)}>{analyzingMove ? "取消分析" : "分析这步"}</Button>
            <Button variant="outline" disabled={!game?.history.length || !!pending || game.status === "resigned" || loadingReplay} onClick={() => void act(local ? "local-undo" : "undo")}>悔棋</Button>
            {!matchId && !local && blackTurn && game?.status === "playing" && <Button disabled={!!pending || !!preview} onClick={() => void act("reply")}>让 Pikafish 应棋</Button>}
            {match && <Button variant="outline" disabled={!!pending || loadingReplay} onClick={() => void openReplay()}>棋谱回放</Button>}
            {match && game?.status === "playing" && <Button variant="destructive" disabled={!!pending || loadingReplay}
              onClick={() => { if (window.confirm("确认投降？本局棋谱会保留。")) void act("resign") }}>投降</Button>}
          </div>}
          {!archive && !humanRecord && <PositionEvaluation key={game?.history.join(" ") + ":" + game?.status}
            historyKey={game?.history.join(" ") ?? ""} status={game?.status} previewing={!!preview} />}
          {(pending === "hint" || pending === "compare") && <p role="status">Pikafish 正在分析…</p>}
          {error && <p className="practice-error" role="alert">{error}</p>}
          {!archive && !playerMove && game?.lines?.length ? (
            <section className="analysis-lines">
              <div className="analysis-heading">
                <h3>引擎分析</h3>
                <Button type="button" size="sm" disabled={!!pending} onClick={continuePlaying}>继续下棋</Button>
              </div>
              <p>深度 {game.lines[0].depth} · {blackTurn ? "黑方" : "红方"}视角</p>
              {game.candidate && <>
                <p>{compare(game.lines[0], game.candidate)}</p>
                <Variation line={game.candidate} blackTurn={blackTurn} title={"候选 " + (game.candidate.steps[0] ? notation(game.candidate.steps[0].move) : "")} onPreview={setPreview} />
              </>}
              {game.lines.map((line, i) => <Variation key={i} line={line} blackTurn={blackTurn} title={i ? "备选 " + i : "推荐走法"} onPreview={setPreview} />)}
            </section>
          ) : null}

        </aside>
      </div>
    </main>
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

function formatEvaluation(evaluation: Evaluation, score: number) {
  if (evaluation.kind === "mate") return score > 0 ? Math.abs(score) + " 步有杀" : Math.abs(score) + " 步被杀"
  return score > 0 ? "+" + score : String(score)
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
  else if (status === "resigned") summary = matchStatus(status)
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
      {evaluation && <>
        <dl className="practice-scores">
          <div><dt>红方估分</dt><dd>{formatEvaluation(evaluation, evaluation.score)}</dd></div>
          <div><dt>黑方估分</dt><dd>{formatEvaluation(evaluation, -evaluation.score)}</dd></div>
        </dl>
        <p>深度 {evaluation.depth} · 同一局面的双方视角</p>
      </>}
    </section>
  )
}

function Variation({ line, blackTurn, title, onPreview }: { line: Line; blackTurn: boolean; title: string; onPreview: (p: { line: Line; count: number }) => void }) {
  const score = line.kind === "mate" ? ((line.score > 0) !== blackTurn ? "红方有杀 · " : "黑方有杀 · ") + Math.abs(line.score) :
    (line.score > 0 ? "+" : "") + line.score
  const events = line.steps.slice(0, 6).flatMap((step, i) => {
    if (!step.capture && !step.check) return []
    const action = step.capture ? "吃" + names[step.capture] + (step.check ? "并将军" : "") : "将军"
    return ["第 " + (i + 1) + " 着，" + ((i % 2 !== 0) !== blackTurn ? "黑方" : "红方") + names[step.piece] + action]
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
