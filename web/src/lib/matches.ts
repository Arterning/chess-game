import { api } from "@/lib/api"

export const difficultyLabels = { easy: "入门", normal: "标准", hard: "挑战" }
export type Difficulty = keyof typeof difficultyLabels

export type MatchSummary = {
  id: number
  difficulty: Difficulty | "human"
  status: string
  plyCount: number
  version: number
  createdAt: string
}

export type MatchDetail<Position> = MatchSummary & { position: Position; branchCount: number }
export type MatchReplay = { boards: string[]; moves: string[] }
export type MatchAction = "play" | "undo" | "resign"

export const matchStatus = (status: string) => {
  switch (status) {
    case "playing": return "进行中"
    case "resigned": return "红方投降"
    case "black-resigned": return "黑方投降"
    case "red-win": return "红方胜"
    case "black-win": return "黑方胜"
    default: return "对弈结束"
  }
}

export const listMatches = (signal?: AbortSignal) => api<MatchSummary[]>("/api/matches", { signal })
export const loadMatch = <Position>(id: string, signal?: AbortSignal) =>
  api<MatchDetail<Position>>("/api/matches/" + id, { signal })
export const createMatch = (difficulty: Difficulty) =>
  api<MatchSummary>("/api/matches", { method: "POST", body: JSON.stringify({ difficulty }) })
export const updateMatch = <Position>(id: string, version: number, action: MatchAction, move: string) =>
  api<MatchDetail<Position>>("/api/matches/" + id + "/actions", {
    method: "POST", body: JSON.stringify({ version, action, move }),
  })
export const loadReplay = (id: string, branch: number, signal?: AbortSignal) =>
  api<MatchReplay>("/api/matches/" + id + "/replay" + (branch ? "?branch=" + branch : ""), { signal })
