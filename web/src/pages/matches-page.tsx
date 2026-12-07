import { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { Button } from "@/components/ui/button"
import { createMatch, difficultyLabels, listMatches, matchStatus, type Difficulty, type MatchSummary } from "@/lib/matches"
import { HomePage } from "@/pages/home-page"

export function MatchPage() {
  const { id } = useParams<{ id: string }>()
  const [search] = useSearchParams()
  return <HomePage key={id} matchId={id} startInReplay={search.get("replay") === "1"} />
}

export function MatchesPage() {
  const navigate = useNavigate()
  const [matches, setMatches] = useState<MatchSummary[]>()
  const [difficulty, setDifficulty] = useState<Difficulty>("normal")
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    listMatches(controller.signal).then(setMatches).catch((cause: Error) => {
      if (!controller.signal.aborted) {
        setMatches([])
        setError(cause.message)
      }
    })
    return () => controller.abort()
  }, [])

  async function start() {
    setStarting(true)
    setError("")
    try {
      const match = await createMatch(difficulty)
      void navigate("/matches/" + match.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法开始对弈")
      setStarting(false)
    }
  }

  return (
    <main className="practice">
      <header className="practice-heading">
        <div><h1>对弈</h1><p>你执红，Pikafish 执黑。每局棋谱自动保存。</p></div>
      </header>
      <div className="match-layout">
        <section className="practice-panel">
          <h2>新对弈</h2>
          <fieldset className="match-difficulty" disabled={starting}>
            <legend>选择难度</legend>
            {(Object.entries(difficultyLabels) as [Difficulty, string][]).map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="difficulty" value={value} checked={difficulty === value} onChange={() => setDifficulty(value)} />
                {label}
              </label>
            ))}
          </fieldset>
          <Button disabled={starting} onClick={() => void start()}>{starting ? "正在开局…" : "开始对弈"}</Button>
        </section>
        <section className="practice-panel">
          <h2>对弈记录</h2>
          {!matches ? <p>正在加载棋谱…</p> : matches.length === 0 && !error ? <p>开局后，棋谱会出现在这里。</p> : null}
          <ul className="match-list">
            {matches?.map((match) => (
              <li key={match.id}>
                <div>
                  <strong>{match.difficulty === "human" ? "真人" : difficultyLabels[match.difficulty]} · {matchStatus(match.status)}</strong>
                  <p>{new Date(match.createdAt).toLocaleString("zh-CN")} · {match.plyCount} 着</p>
                </div>
                <Link to={"/matches/" + match.id + (match.status === "playing" && match.difficulty !== "human" ? "" : "?replay=1")} className="match-link">
                  {match.status === "playing" && match.difficulty !== "human" ? "进入对弈" : "查看棋谱"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {error && <p className="practice-error" role="alert">{error}</p>}
    </main>
  )
}
