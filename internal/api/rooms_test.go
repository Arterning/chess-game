package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/glebarez/sqlite"
	"go-quick/internal/model"
	"gorm.io/gorm"
)

func TestRoomMoveResponseMatchesPolledPosition(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "rooms.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.Match{}, &model.Room{}); err != nil {
		t.Fatal(err)
	}
	handler := NewHandler(db)
	call := func(method, path, token, body string, status int, result any) {
		t.Helper()
		request := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			request.Header.Set("Authorization", "Bearer "+token)
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != status {
			t.Fatalf("%s %s: %d %s", method, path, recorder.Code, recorder.Body)
		}
		if err := json.Unmarshal(recorder.Body.Bytes(), result); err != nil {
			t.Fatal(err)
		}
	}

	var red, black struct{ Code, Token string }
	call(http.MethodPost, "/api/rooms", "", "", http.StatusCreated, &red)
	url := "/api/rooms/" + red.Code
	call(http.MethodPost, url+"/join", "", "", http.StatusOK, &black)
	var started roomView
	call(http.MethodPost, url+"/actions", red.Token, `{"action":"ready","ready":true}`, http.StatusOK, &started)
	call(http.MethodPost, url+"/actions", black.Token, `{"action":"ready","ready":true}`, http.StatusOK, &started)
	moves := []struct{ move, mover, opponent string }{{"a0a1", red.Token, black.Token}, {"a9a8", black.Token, red.Token}}
	version := started.Version
	previousBoard := started.Position.Board
	for index, move := range moves {
		body, err := json.Marshal(map[string]any{"action": "play", "move": move.move, "version": version})
		if err != nil {
			t.Fatal(err)
		}
		var posted, polled roomView
		call(http.MethodPost, url+"/actions", move.mover, string(body), http.StatusOK, &posted)
		call(http.MethodGet, url, move.opponent, "", http.StatusOK, &polled)
		if posted.Revision != polled.Revision || posted.Version != polled.Version ||
			posted.Position.Board != polled.Position.Board || !reflect.DeepEqual(posted.Position.History, polled.Position.History) {
			t.Fatalf("move %s: mover snapshot and opponent snapshot differ", move.move)
		}
		if posted.Position.Board == previousBoard || len(posted.Position.History) != index+1 || posted.Position.History[index] != move.move {
			t.Fatalf("move %s: mover received an unchanged position", move.move)
		}
		if len(posted.Position.Legal) != 0 || len(polled.Position.Legal) == 0 {
			t.Fatalf("move %s: turn not transferred to opponent", move.move)
		}
		version, previousBoard = posted.Version, posted.Position.Board
	}
}
