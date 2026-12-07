package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"go-quick/internal/practice"
)

func TestPracticeRoute(t *testing.T) {
	handler := NewHandler(nil)
	request := func(body string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/practice", strings.NewReader(body)))
		return response
	}

	response := request(`{"action":"state","history":[]}`)
	var state practice.Result
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &state) != nil ||
		len(state.Board) != 90 || len(state.Legal) != 44 {
		t.Fatalf("initial state: %d %s", response.Code, response.Body)
	}

	response = request(`{"action":"play","history":[],"move":"b0b2"}`)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("illegal move: %d %s", response.Code, response.Body)
	}
}
