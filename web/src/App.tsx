import { useCallback, useEffect, useState } from "react"
import type { ReactNode } from "react"
import { Activity, ArrowDown, Check, Laptop, LoaderCircle, Monitor, RefreshCw, Server } from "lucide-react"
import { Button } from "@/components/ui/button"

type Health = {
  name: string
  status: string
  timestamp: string
}

export function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "")
      const response = await fetch(`${apiBase}/api/health`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setHealth((await response.json()) as Health)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reach the Go API")
      setHealth(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <main className="min-h-svh bg-[#f5f6f2] px-5 py-10 text-[#34392f] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#829071]">Go Quick</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Go + HTTP + Wails starter</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#777d70]">
              A small, reusable foundation for building one frontend against a Go HTTP API, then running it in a browser or a native desktop window.
            </p>
          </div>
          <Button variant="outline" onClick={() => void refresh()} disabled={loading} className="gap-2 rounded-xl border-[#dfe3d8] bg-white">
            {loading ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Check API
          </Button>
        </header>

        <section className="mt-8 rounded-2xl border border-[#e2e5dc] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className={`grid size-10 place-items-center rounded-xl ${health ? "bg-[#e8eee2] text-[#647a54]" : error ? "bg-[#fff0eb] text-[#a66550]" : "bg-[#f0f1ed] text-[#858a7f]"}`}>
              {health ? <Check size={19} /> : <Activity size={19} />}
            </div>
            <div>
              <h2 className="font-semibold">HTTP API status</h2>
              <p className="text-sm text-[#81867a]">{loading ? "Connecting…" : health ? "Connected" : error ? "Not connected" : "Waiting for the first check"}</p>
            </div>
          </div>
          {health && <div className="mt-5 grid gap-3 border-t border-[#eef0ea] pt-4 text-sm sm:grid-cols-3"><Info label="Service" value={health.name} /><Info label="Status" value={health.status} /><Info label="Checked at" value={new Date(health.timestamp).toLocaleTimeString()} /></div>}
          {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff5f1] px-3 py-2 text-sm text-[#9b5748]">{error}. Start the Go server with <code>go run ./cmd/server</code>.</p>}
        </section>

        <section className="mt-5 rounded-2xl border border-[#e2e5dc] bg-white p-5 sm:p-6">
          <h2 className="font-semibold">One API, two runtimes</h2>
          <p className="mt-1 text-sm text-[#81867a]">The browser UI and desktop webview both call the same HTTP endpoints.</p>
          <div className="mt-5 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <Runtime icon={<Monitor size={18} />} title="React + Vite" detail="Shared frontend" />
            <ArrowDown className="mx-auto rotate-[-90deg] text-[#a5aa9c]" size={18} />
            <Runtime icon={<Server size={18} />} title="Go HTTP API" detail="Shared application layer" />
            <ArrowDown className="mx-auto rotate-[-90deg] text-[#a5aa9c]" size={18} />
            <div className="grid gap-2">
              <Runtime icon={<Laptop size={18} />} title="Wails desktop" detail="Local server, embedded UI" />
              <Runtime icon={<Monitor size={18} />} title="Browser / B-S" detail="Separately hosted UI" />
            </div>
          </div>
        </section>

        <p className="mt-5 text-center text-xs text-[#9a9e94]">Demo endpoint: <code>GET /api/health</code> · no domain logic included</p>
      </div>
    </main>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-[#9a9e94]">{label}</p><p className="mt-1 font-mono text-xs text-[#555b4e]">{value}</p></div>
}

function Runtime({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="rounded-xl border border-[#e7e9e2] bg-[#fbfcf9] p-3"><div className="flex items-center gap-2 text-[#6d805d]">{icon}<p className="text-sm font-semibold text-[#454b3f]">{title}</p></div><p className="mt-1.5 text-xs text-[#858a7e]">{detail}</p></div>
}

export default App
