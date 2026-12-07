import { useCallback, useEffect, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { ApiError } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { BoardGrid, MovingPiece, boardPoint, files, indexOf, names, pieceMoveDuration, red, square } from "@/components/xiangqi-board"
import { actInRoom, createRoom, joinRoom, lastRoom, loadRoom, rememberSeat, rememberedSeat, validRoomCode, type Room, type Seat } from "@/lib/rooms"
import "./practice.css"

export function RoomsPage() {
  const navigate = useNavigate()
  const [code, setCode] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")
  const recent = lastRoom()

  async function create() {
    setCreating(true)
    setError("")
    try {
      const seat = await createRoom()
      rememberSeat(seat)
      void navigate("/rooms/" + seat.code, { state: seat })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "创建房间失败")
      setCreating(false)
    }
  }

  return (
    <main className="practice">
      <header className="practice-heading"><div><h1>房间</h1><p>邀请好友进行真人对弈。</p></div></header>
      <div className="match-layout">
        <section className="practice-panel">
          <h2>创建房间</h2>
          <p>创建后你执红，可以把房间号或链接发给好友。</p>
          <div className="practice-actions">
            <Button disabled={creating} onClick={() => void create()}>{creating ? "正在创建…" : "创建房间"}</Button>
            {recent && <Link to={"/rooms/" + recent} className="match-link">返回上次房间</Link>}
          </div>
        </section>
        <form className="practice-panel room-join" onSubmit={(event) => {
          event.preventDefault()
          if (validRoomCode(code)) void navigate("/rooms/" + code)
        }}>
          <h2>加入房间</h2>
          <label htmlFor="room-code">房间号</label>
          <input id="room-code" value={code} maxLength={8} autoCapitalize="characters" spellCheck={false}
            onChange={(event) => setCode(event.target.value.trim().toUpperCase())} />
          <Button type="submit" disabled={!validRoomCode(code)}>进入房间</Button>
        </form>
      </div>
      {error && <p className="practice-error" role="alert">{error}</p>}
    </main>
  )
}

export function RoomPage() {
  const { code = "" } = useParams<{ code: string }>()
  const location = useLocation()
  const normalized = code.toUpperCase()
  const seat = location.state as Seat | null
  return <RoomView key={normalized} code={normalized} initialToken={seat?.code === normalized ? seat.token : ""} />
}

function RoomView({ code, initialToken }: { code: string; initialToken: string }) {
  const [token, setToken] = useState(() => initialToken || rememberedSeat(code))
  const [room, setRoom] = useState<Room>()
  const latest = useRef<Room>(undefined)
  const submitting = useRef(false)
  const timer = useRef<number>(undefined)
  const linkRef = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState("")
  const [motion, setMotion] = useState<{ move: string; piece: string }>()
  const [animating, setAnimating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [connectionError, setConnectionError] = useState("")
  const [copyMessage, setCopyMessage] = useState("")

  const receive = useCallback((next: Room) => {
    const previous = latest.current
    if (previous && next.revision <= previous.revision) return
    latest.current = next
    if (previous && next.position.history.length === previous.position.history.length + 1) {
      const move = next.position.history.at(-1)!
      setMotion({ move, piece: next.position.board[indexOf(move.slice(2))] })
      setSelected("")
      window.clearTimeout(timer.current)
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setAnimating(true)
        timer.current = window.setTimeout(() => setAnimating(false), pieceMoveDuration)
      }
    } else if (previous && next.position.history.length !== previous.position.history.length) {
      setMotion(undefined)
      setSelected("")
    }
    setRoom(next)
  }, [])

  useEffect(() => {
    if (!token || !validRoomCode(code)) return
    const controller = new AbortController()
    let pollingTimer: number | undefined
    async function poll() {
      try {
        const next = await loadRoom(code, token, controller.signal)
        if (!controller.signal.aborted) {
          receive(next)
          setConnectionError("")
        }
      } catch (cause) {
        if (!controller.signal.aborted) setConnectionError(cause instanceof Error ? cause.message : "连接中断，正在重试")
      } finally {
        if (!controller.signal.aborted) pollingTimer = window.setTimeout(() => void poll(), 900)
      }
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(pollingTimer)
      window.clearTimeout(timer.current)
    }
  }, [code, token, receive])

  async function act(action: Parameters<typeof actInRoom>[2]) {
    const before = latest.current
    if (!before || submitting.current) return
    if (action.action !== "ready" && action.version !== before.version) {
      setSelected("")
      return
    }

    submitting.current = true
    setBusy(true)
    setError("")
    try {
      receive(await actInRoom(code, token, action))
      setConnectionError("")
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        try {
          receive(await loadRoom(code, token))
          const current = latest.current ?? before
          setConnectionError("")
          setSelected("")
          if (action.action === "play" && current.position.history[before.position.history.length] === action.move) return
          const samePosition = current.position.history.join(" ") === before.position.history.join(" ")
          if (action.action === "play" && samePosition && current.version !== action.version &&
            current.position.status === "playing" && current.position.legal.includes(action.move)) {
            receive(await actInRoom(code, token, { ...action, version: current.version }))
            return
          }
          if (action.action === "ready" && current.position.status !== "waiting") return
          setError("已同步最新棋局。" + (current.position.legal.length ? " 请重新选子走棋。" : ""))
        } catch (syncError) {
          setError(syncError instanceof Error ? syncError.message : "棋局同步失败，请重试")
        }
      } else {
        setError(cause instanceof Error ? cause.message : "房间操作失败")
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  async function join() {
    setBusy(true)
    setError("")
    try {
      const seat = await joinRoom(code)
      rememberSeat(seat)
      setToken(seat.token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加入房间失败")
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + "/rooms/" + code)
      setCopyMessage("邀请链接已复制")
    } catch {
      linkRef.current?.focus()
      linkRef.current?.select()
      setCopyMessage("已选中邀请链接，可以手动复制")
    }
  }

  const position = room?.position
  const waiting = position?.status === "waiting"
  const playing = position?.status === "playing"
  const flipped = room?.side === "black"
  const ownTurn = !!room && ((room.position.history.length % 2 === 0) === !flipped)
  const interactive = playing && ownTurn && !!position.legal.length && !busy && !animating && !connectionError
  const ready = flipped ? room?.blackReady : room?.redReady
  const last = position?.history.at(-1)
  const invalidCode = !validRoomCode(code)
  const message = position?.status === "red-win" ? "红方胜" : position?.status === "black-win" ? "黑方胜" :
    position?.status === "resigned" ? "红方投降 · 黑方胜" : position?.status === "black-resigned" ? "黑方投降 · 红方胜" :
    playing ? (ownTurn ? "轮到你走棋" : "等待对手走棋") + (position.check ? " · 将军" : "") : "等待双方准备"

  return (
    <main className="practice">
      <header className="practice-heading">
        <div><h1>真人对弈</h1><p>房间 {code}{room && " · 你执" + (flipped ? "黑" : "红")}</p></div>
        <Link className="match-link" to="/rooms">房间菜单</Link>
      </header>
      {invalidCode ? <p role="alert">房间号格式有误。</p> : !token ? (
        <section className="practice-panel">
          <p>加入后你将执黑。</p>
          <Button disabled={busy} onClick={() => void join()}>{busy ? "正在加入…" : "加入房间"}</Button>
        </section>
      ) : !room ? <p role="status">{connectionError || "正在连接房间…"}</p> : (
        <div className="practice-layout">
          <section aria-label="象棋棋盘">
            <div className="practice-status" aria-live="polite"><strong>{message}</strong></div>
            <div className="xiangqi-board">
              <BoardGrid />
              {Array.from({ length: 90 }, (_, display) => {
                const index = flipped ? 89 - display : display
                const piece = room.position.board[index]
                const coordinate = square(index)
                const legal = !!selected && room.position.legal.includes(selected + coordinate)
                return <button type="button" key={coordinate} className="board-point" style={boardPoint(display)}
                  aria-label={coordinate + (piece === "." ? " 空位" : " " + (red(piece) ? "红" : "黑") + names[piece])}
                  aria-pressed={coordinate === selected} disabled={!interactive}
                  data-legal={legal} data-last={coordinate === last?.slice(0, 2) || coordinate === last?.slice(2)}
                  onClick={() => {
                    if (piece !== "." && red(piece) !== flipped) {
                      setSelected(coordinate === selected ? "" : coordinate)
                    } else if (legal) {
                      void act({ action: "play", move: selected + coordinate, version: room.version })
                    }
                  }}>
                  {piece === "." ? legal && <span className="legal-point" /> :
                    <span className={"xiangqi-piece" + (red(piece) ? " red-piece" : "")}
                      style={coordinate === motion?.move.slice(2) ? { visibility: "hidden" } : undefined}>{names[piece]}</span>}
                </button>
              })}
              {motion && <MovingPiece key={motion.move + ":" + room.position.history.length} {...motion} moving flipped={flipped} />}
            </div>
            <div className="board-files" aria-hidden="true">{(flipped ? [...files].reverse() : [...files]).map((file) => <span key={file}>{file}</span>)}</div>
          </section>
          <aside className="practice-panel">
            <h2>{waiting ? "房间准备" : "对弈状态"}</h2>
            {waiting ? <>
              <dl className="room-seats">
                <div><dt>红方{!flipped && "（你）"}</dt><dd>{room.redReady ? "已准备" : "未准备"}</dd></div>
                <div><dt>黑方{flipped && "（你）"}</dt><dd>{!room.blackJoined ? "等待加入" : room.blackReady ? "已准备" : "未准备"}</dd></div>
              </dl>
              <Button disabled={busy || !!connectionError} onClick={() => void act({ action: "ready", ready: !ready })}>
                {ready ? "取消准备" : "准备"}
              </Button>
              <div className="room-share">
                <label htmlFor="room-invite">邀请链接</label>
                <input ref={linkRef} id="room-invite" readOnly value={window.location.origin + "/rooms/" + code} />
                <Button variant="outline" onClick={() => void copyLink()}>复制链接</Button>
                {copyMessage && <p role="status">{copyMessage}</p>}
              </div>
            </> : playing ? <>
              <p>{position.history.length} 着</p>
              <Button variant="destructive" disabled={busy || animating || !!connectionError} onClick={() => {
                if (window.confirm("确认投降？本局棋谱会保留。")) void act({ action: "resign", version: room.version })
              }}>投降</Button>
            </> : <>
              <p>{message}</p>
              <Link className="match-link room-replay-link" to={"/matches/" + room.matchId + "?replay=1"}>查看棋谱</Link>
            </>}
            {connectionError && <p role="status">{connectionError}</p>}
          </aside>
        </div>
      )}
      {error && <p className="practice-error" role="alert">{error}</p>}
    </main>
  )
}
