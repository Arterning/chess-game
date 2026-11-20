const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "")

export type Health = {
  name: string
  status: string
  database: string
  timestamp: string
}

export type AppSetting = {
  key: string
  value: string
  createdAt: string
  updatedAt: string
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error || `HTTP ${response.status}`)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
