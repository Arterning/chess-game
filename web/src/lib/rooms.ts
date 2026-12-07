import { api } from "@/lib/api"

export type Seat = { code: string; token: string }
export type Room = {
  code: string
  side: "red" | "black"
  redReady: boolean
  blackReady: boolean
  blackJoined: boolean
  revision: number
  version: number
  matchId: number
  position: { board: string; history: string[]; legal: string[]; status: string; check: boolean }
}
type RoomAction = { action: "ready"; ready: boolean } |
  { action: "play"; move: string; version: number } |
  { action: "resign"; version: number }

const seatKey = (code: string) => "xiangqi.room." + code
export const validRoomCode = (code: string) => /^[A-Z2-7]{8}$/.test(code)
const roomPath = (code: string) => "/api/rooms/" + encodeURIComponent(code)

export function rememberSeat(seat: Seat) {
  try {
    sessionStorage.setItem(seatKey(seat.code), seat.token)
    sessionStorage.setItem("xiangqi.lastRoom", seat.code)
  } catch {
    // The active page can continue with the token in memory.
  }
}

export function rememberedSeat(code: string) {
  try { return sessionStorage.getItem(seatKey(code)) ?? "" } catch { return "" }
}

export function lastRoom() {
  try { return sessionStorage.getItem("xiangqi.lastRoom") } catch { return null }
}

export const createRoom = () => api<Seat>("/api/rooms", { method: "POST" })
export const joinRoom = (code: string) => api<Seat>(roomPath(code) + "/join", { method: "POST" })
export const loadRoom = (code: string, token: string, signal?: AbortSignal) =>
  api<Room>(roomPath(code), { headers: { Authorization: "Bearer " + token }, signal })
export const actInRoom = (code: string, token: string, action: RoomAction) =>
  api<Room>(roomPath(code) + "/actions", {
    method: "POST", headers: { Authorization: "Bearer " + token }, body: JSON.stringify(action),
  })
