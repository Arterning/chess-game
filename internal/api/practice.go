package api

import (
	"go-quick/internal/practice"
	"net/http"
)

func registerPractice(mux *http.ServeMux) {
	slot := make(chan struct{}, 1)
	evaluationSlot := make(chan struct{}, 1)
	mux.HandleFunc("POST /api/practice", func(w http.ResponseWriter, r *http.Request) {
		var input practice.Request
		if !decodeJSON(w, r, &input) {
			return
		}
		switch input.Action {
		case "state", "undo", "local-play", "local-undo":
		case "evaluate":
			select {
			case evaluationSlot <- struct{}{}:
				defer func() { <-evaluationSlot }()
			case <-r.Context().Done():
				return
			}
		default:
			select {
			case slot <- struct{}{}:
				defer func() { <-slot }()
			default:
				writeError(w, 503, "引擎正在分析，请稍后再试")
				return
			}
		}
		result, status, err := practice.Run(r.Context(), input)
		if err != nil {
			writeError(w, status, err.Error())
			return
		}
		writeJSON(w, 200, result)
	})
}
