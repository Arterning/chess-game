package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"go-quick/internal/model"
	"go-quick/internal/practice"
	"gorm.io/gorm"
)

type matchSummary struct {
	ID         uint      `json:"id"`
	Difficulty string    `json:"difficulty"`
	Status     string    `json:"status"`
	PlyCount   int       `json:"plyCount"`
	Version    uint      `json:"version"`
	CreatedAt  time.Time `json:"createdAt"`
}

type matchDetail struct {
	matchSummary
	Position    practice.Result `json:"position"`
	BranchCount int             `json:"branchCount"`
}

func summarizeMatch(game model.Match) matchSummary {
	return matchSummary{game.ID, game.Difficulty, game.Status, game.PlyCount, game.Version, game.CreatedAt}
}

func decodeMatchMoves(game model.Match) ([]string, [][]string, error) {
	var moves []string
	var branches [][]string
	if err := json.Unmarshal([]byte(game.MovesJSON), &moves); err != nil {
		return nil, nil, err
	}
	if err := json.Unmarshal([]byte(game.BranchesJSON), &branches); err != nil {
		return nil, nil, err
	}
	return moves, branches, nil
}

func matchResponse(game model.Match, position practice.Result, branchCount int) matchDetail {
	if game.Status != "playing" {
		position.Status = game.Status
		position.Legal = []string{}
	}
	return matchDetail{summarizeMatch(game), position, branchCount}
}

func loadMatch(w http.ResponseWriter, r *http.Request, db *gorm.DB) (model.Match, bool) {
	var game model.Match
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 32)
	if err != nil || id == 0 {
		writeError(w, http.StatusNotFound, "找不到这局对弈")
		return game, false
	}
	err = db.WithContext(r.Context()).First(&game, id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		writeError(w, http.StatusNotFound, "找不到这局对弈")
		return game, false
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取对弈失败")
		return game, false
	}
	return game, true
}

func registerMatches(mux *http.ServeMux, db *gorm.DB) {
	playSlot := make(chan struct{}, 1)
	mux.HandleFunc("GET /api/matches", func(w http.ResponseWriter, r *http.Request) {
		var rows []model.Match
		err := db.WithContext(r.Context()).Select("id", "difficulty", "status", "ply_count", "version", "created_at").Where("status <> ?", "waiting").Order("id DESC").Find(&rows).Error
		if err != nil {
			writeError(w, http.StatusInternalServerError, "读取对弈列表失败")
			return
		}
		summaries := make([]matchSummary, 0, len(rows))
		for _, game := range rows {
			summaries = append(summaries, summarizeMatch(game))
		}
		writeJSON(w, http.StatusOK, summaries)
	})
	mux.HandleFunc("POST /api/matches", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Difficulty string `json:"difficulty"`
		}
		if !decodeJSON(w, r, &input) {
			return
		}
		if !practice.ValidDifficulty(input.Difficulty) {
			writeError(w, http.StatusBadRequest, "请选择有效的对弈难度")
			return
		}
		game := model.Match{Difficulty: input.Difficulty, Status: "playing", MovesJSON: "[]", BranchesJSON: "[]", Version: 1}
		if err := db.WithContext(r.Context()).Create(&game).Error; err != nil {
			writeError(w, http.StatusInternalServerError, "创建对弈失败")
			return
		}
		position, _, _ := practice.Run(r.Context(), practice.Request{Action: "state"})
		writeJSON(w, http.StatusCreated, matchResponse(game, position, 0))
	})
	mux.HandleFunc("GET /api/matches/{id}", func(w http.ResponseWriter, r *http.Request) {
		game, ok := loadMatch(w, r, db)
		if !ok {
			return
		}
		moves, branches, err := decodeMatchMoves(game)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "棋谱无法读取")
			return
		}
		position, _, err := practice.Run(r.Context(), practice.Request{Action: "state", History: moves})
		if err != nil {
			writeError(w, http.StatusInternalServerError, "棋谱无法恢复")
			return
		}
		writeJSON(w, http.StatusOK, matchResponse(game, position, len(branches)))
	})
	mux.HandleFunc("GET /api/matches/{id}/replay", func(w http.ResponseWriter, r *http.Request) {
		game, ok := loadMatch(w, r, db)
		if !ok {
			return
		}
		moves, branches, err := decodeMatchMoves(game)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "棋谱无法读取")
			return
		}
		if raw := r.URL.Query().Get("branch"); raw != "" {
			branch, err := strconv.Atoi(raw)
			if err != nil || branch < 1 || branch > len(branches) {
				writeError(w, http.StatusNotFound, "找不到这条棋谱")
				return
			}
			moves = branches[branch-1]
		}
		frames, err := practice.ReplayBoards(moves)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "棋谱无法回放")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"moves": moves, "boards": frames})
	})
	mux.HandleFunc("POST /api/matches/{id}/actions", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Action  string `json:"action"`
			Move    string `json:"move"`
			Version uint   `json:"version"`
		}
		if !decodeJSON(w, r, &input) {
			return
		}
		switch input.Action {
		case "play", "undo", "resign":
		default:
			writeError(w, http.StatusBadRequest, "未知的对弈操作")
			return
		}
		game, ok := loadMatch(w, r, db)
		if !ok {
			return
		}
		if game.Difficulty == "human" {
			writeError(w, http.StatusForbidden, "真人对弈须在房间中操作")
			return
		}
		if input.Version != game.Version {
			writeError(w, http.StatusConflict, "这局对弈已更新，请刷新页面后继续")
			return
		}
		if game.Status != "playing" && (input.Action != "undo" || game.Status == "resigned") {
			writeError(w, http.StatusConflict, "这局对弈已结束")
			return
		}
		moves, branches, err := decodeMatchMoves(game)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "棋谱无法读取")
			return
		}
		if input.Action == "play" {
			select {
			case playSlot <- struct{}{}:
				defer func() { <-playSlot }()
			default:
				writeError(w, http.StatusServiceUnavailable, "引擎正在应棋，请稍后再试")
				return
			}
		}
		action := input.Action
		if action == "resign" {
			action = "state"
		}
		position, status, err := practice.RunWithDifficulty(r.Context(), practice.Request{Action: action, History: moves, Move: input.Move}, game.Difficulty)
		if err != nil {
			writeError(w, status, err.Error())
			return
		}
		if input.Action == "undo" && len(position.History) < len(moves) {
			branches = append(branches, moves)
		}
		game.Status = position.Status
		if input.Action == "resign" {
			game.Status = "resigned"
		}
		if err := saveMatch(r, db, &game, position.History, branches); err != nil {
			if errors.Is(err, errMatchChanged) {
				writeError(w, http.StatusConflict, "这局对弈已更新，请刷新页面后继续")
				return
			}
			writeError(w, http.StatusInternalServerError, "保存对弈失败")
			return
		}
		writeJSON(w, http.StatusOK, matchResponse(game, position, len(branches)))
	})
}

var errMatchChanged = fmt.Errorf("match version changed")

func saveMatch(r *http.Request, db *gorm.DB, game *model.Match, moves []string, branches [][]string) error {
	historyJSON, err := json.Marshal(moves)
	if err != nil {
		return err
	}
	branchesJSON, err := json.Marshal(branches)
	if err != nil {
		return err
	}
	result := db.WithContext(r.Context()).Model(&model.Match{}).Where("id = ? AND version = ?", game.ID, game.Version).Updates(map[string]any{
		"moves_json": string(historyJSON), "branches_json": string(branchesJSON), "ply_count": len(moves),
		"version": game.Version + 1, "status": game.Status,
	})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return errMatchChanged
	}
	game.MovesJSON = string(historyJSON)
	game.BranchesJSON = string(branchesJSON)
	game.PlyCount = len(moves)
	game.Version++
	return nil
}
