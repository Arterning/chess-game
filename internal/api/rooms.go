package api

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"sync"

	"go-quick/internal/model"
	"go-quick/internal/practice"
	"gorm.io/gorm"
)

type roomProblem struct {
	status  int
	message string
}

func (problem roomProblem) Error() string { return problem.message }

func writeRoomError(w http.ResponseWriter, err error) {
	var problem roomProblem
	switch {
	case errors.As(err, &problem):
		writeError(w, problem.status, problem.message)
	case errors.Is(err, gorm.ErrRecordNotFound):
		writeError(w, http.StatusNotFound, "找不到这个房间")
	case errors.Is(err, errMatchChanged):
		writeError(w, http.StatusConflict, "棋局已更新，请稍后重试")
	default:
		writeError(w, http.StatusInternalServerError, "房间操作失败，请重试")
	}
}

type roomView struct {
	Code        string          `json:"code"`
	Side        string          `json:"side"`
	BlackJoined bool            `json:"blackJoined"`
	RedReady    bool            `json:"redReady"`
	BlackReady  bool            `json:"blackReady"`
	Revision    uint            `json:"revision"`
	MatchID     uint            `json:"matchId"`
	Version     uint            `json:"version"`
	Position    practice.Result `json:"position"`
}

func roomKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func roomSeat(room model.Room, authorization string) (string, error) {
	token, ok := strings.CutPrefix(authorization, "Bearer ")
	if ok && token != "" {
		key := roomKey(token)
		if key == room.RedKey {
			return "red", nil
		}
		if key == room.BlackKey {
			return "black", nil
		}
	}
	return "", roomProblem{http.StatusUnauthorized, "请从原来的浏览器标签页继续，或使用有效的房间席位"}
}

func readRoom(db *gorm.DB, code string) (model.Room, model.Match, error) {
	var room model.Room
	var game model.Match
	if err := db.First(&room, "code = ?", strings.ToUpper(code)).Error; err != nil {
		return room, game, err
	}
	err := db.First(&game, room.MatchID).Error
	return room, game, err
}

func roomSnapshot(r *http.Request, room model.Room, game model.Match, side string) (roomView, error) {
	moves, _, err := decodeMatchMoves(game)
	if err != nil {
		return roomView{}, err
	}
	position, _, err := practice.Run(r.Context(), practice.Request{Action: "state", History: moves})
	if err != nil {
		return roomView{}, err
	}
	position.Status = game.Status
	if game.Status != "playing" || (len(moves)%2 == 0) != (side == "red") {
		position.Legal = []string{}
	}
	return roomView{
		Code: room.Code, Side: side, BlackJoined: room.BlackKey != "", RedReady: room.RedReady, BlackReady: room.BlackReady,
		Revision: room.Revision, MatchID: game.ID, Version: game.Version, Position: position,
	}, nil
}

func registerRooms(mux *http.ServeMux, db *gorm.DB) {
	// Keep the readiness transition and game update serialized within this server.
	var mutations sync.Mutex
	mux.HandleFunc("POST /api/rooms", func(w http.ResponseWriter, r *http.Request) {
		token := rand.Text()
		game := model.Match{Difficulty: "human", Status: "waiting", MovesJSON: "[]", BranchesJSON: "[]", Version: 1}
		room := model.Room{Code: rand.Text()[:8], RedKey: roomKey(token), Revision: 1}
		err := db.WithContext(r.Context()).Transaction(func(tx *gorm.DB) error {
			if err := tx.Create(&game).Error; err != nil {
				return err
			}
			room.MatchID = game.ID
			return tx.Create(&room).Error
		})
		if err != nil {
			writeRoomError(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, map[string]string{"code": room.Code, "token": token})
	})

	mux.HandleFunc("POST /api/rooms/{code}/join", func(w http.ResponseWriter, r *http.Request) {
		mutations.Lock()
		defer mutations.Unlock()
		token := rand.Text()
		code := strings.ToUpper(r.PathValue("code"))
		changed := db.WithContext(r.Context()).Model(&model.Room{}).Where("code = ? AND black_key = ?", code, "").
			Updates(map[string]any{"black_key": roomKey(token), "revision": gorm.Expr("revision + 1")})
		if changed.Error != nil {
			writeRoomError(w, changed.Error)
			return
		}
		if changed.RowsAffected == 0 {
			var count int64
			if err := db.WithContext(r.Context()).Model(&model.Room{}).Where("code = ?", code).Count(&count).Error; err != nil {
				writeRoomError(w, err)
				return
			}
			if count == 0 {
				writeRoomError(w, gorm.ErrRecordNotFound)
				return
			}
			writeRoomError(w, roomProblem{http.StatusConflict, "房间已有两位玩家"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"code": code, "token": token})
	})

	mux.HandleFunc("GET /api/rooms/{code}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		var view roomView
		err := db.WithContext(r.Context()).Transaction(func(tx *gorm.DB) error {
			room, game, err := readRoom(tx, r.PathValue("code"))
			if err != nil {
				return err
			}
			side, err := roomSeat(room, r.Header.Get("Authorization"))
			if err != nil {
				return err
			}
			view, err = roomSnapshot(r, room, game, side)
			return err
		})
		if err != nil {
			writeRoomError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, view)
	})

	mux.HandleFunc("POST /api/rooms/{code}/actions", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Action  string `json:"action"`
			Ready   bool   `json:"ready"`
			Move    string `json:"move"`
			Version uint   `json:"version"`
		}
		if !decodeJSON(w, r, &input) {
			return
		}
		mutations.Lock()
		defer mutations.Unlock()
		var view roomView
		err := db.WithContext(r.Context()).Transaction(func(tx *gorm.DB) error {
			room, game, err := readRoom(tx, r.PathValue("code"))
			if err != nil {
				return err
			}
			side, err := roomSeat(room, r.Header.Get("Authorization"))
			if err != nil {
				return err
			}
			moves, branches, err := decodeMatchMoves(game)
			if err != nil {
				return err
			}
			switch input.Action {
			case "ready":
				if game.Status != "waiting" {
					return roomProblem{http.StatusConflict, "棋局已经开始"}
				}
				if side == "red" {
					room.RedReady = input.Ready
				} else {
					room.BlackReady = input.Ready
				}
				if room.RedReady && room.BlackReady {
					game.Status = "playing"
					if err := saveMatch(r, tx, &game, moves, branches); err != nil {
						return err
					}
				}
			case "play", "resign":
				if game.Status != "playing" {
					return roomProblem{http.StatusConflict, "当前棋局无法进行此操作"}
				}
				if input.Version != game.Version {
					return errMatchChanged
				}
				if input.Action == "play" {
					if (len(moves)%2 == 0) != (side == "red") {
						return roomProblem{http.StatusConflict, "还没有轮到你走棋"}
					}
					position, err := practice.PlayHuman(moves, input.Move)
					if err != nil {
						return roomProblem{http.StatusBadRequest, err.Error()}
					}
					game.Status, moves = position.Status, position.History
				} else {
					game.Status = "resigned"
					if side == "black" {
						game.Status = "black-resigned"
					}
				}
				if err := saveMatch(r, tx, &game, moves, branches); err != nil {
					return err
				}
			default:
				return roomProblem{http.StatusBadRequest, "未知的房间操作"}
			}
			room.Revision++
			changed := tx.Model(&model.Room{}).Where("code = ? AND revision = ?", room.Code, room.Revision-1).
				Updates(map[string]any{"red_ready": room.RedReady, "black_ready": room.BlackReady, "revision": room.Revision})
			if changed.Error != nil {
				return changed.Error
			}
			if changed.RowsAffected != 1 {
				return errMatchChanged
			}
			view, err = roomSnapshot(r, room, game, side)
			return err
		})
		if err != nil {
			writeRoomError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, view)
	})
}
