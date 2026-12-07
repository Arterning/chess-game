import type { ReactNode } from "react"
import { Navigate, NavLink, Outlet, Route, Routes } from "react-router"
import { Home, Moon, Settings2, Sun, Zap } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { HomePage } from "@/pages/home-page"
import { MatchPage, MatchesPage } from "@/pages/matches-page"
import { RoomPage, RoomsPage } from "@/pages/rooms-page"
import { SettingsPage } from "@/pages/settings-page"

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="matches" element={<MatchesPage />} />
        <Route path="matches/:id" element={<MatchPage />} />
        <Route path="rooms" element={<RoomsPage />} />
        <Route path="rooms/:code" element={<RoomPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function AppShell() {
  const { theme, setTheme } = useTheme()
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 sm:gap-7 sm:px-5 sm:px-8">
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid size-8 place-items-center rounded-xl bg-primary text-primary-foreground"><Zap size={17} /></span>
            象棋
          </NavLink>
          <nav className="flex h-full items-center gap-1">
            <NavItem to="/" icon={<Home size={15} />} label="练习" end />
            <NavItem to="/matches" label="对弈" />
            <NavItem to="/rooms" label="房间" />
            <NavItem to="/settings" icon={<Settings2 size={15} />} label="设置" />
          </nav>
          <button
            type="button"
            onClick={() => setTheme(dark ? "light" : "dark")}
            aria-label={dark ? "切换到浅色模式" : "切换到深色模式"}
            title={dark ? "浅色模式" : "深色模式"}
            className="ml-auto grid size-9 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-accent hover:text-accent-foreground"
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  )
}

function NavItem({ to, icon, label, end = false }: { to: string; icon?: ReactNode; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `flex items-center gap-2 rounded-xl px-2 py-2 text-sm sm:px-3 transition ${isActive ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"}`}>
      {icon && <span className="hidden sm:inline-flex">{icon}</span>}{label}
    </NavLink>
  )
}
