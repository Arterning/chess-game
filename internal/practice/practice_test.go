package practice

import (
	"bufio"
	"context"
	"io"
	"strings"
	"testing"
)

func TestInitialMoveCounts(t *testing.T) {
	b := initialBoard()
	moves := b.legalMoves(true)
	if len(moves) != 44 {
		t.Fatalf("initial position: got %d legal moves, want 44", len(moves))
	}
	replies := 0
	for _, move := range moves {
		from, to, _ := squares(move)
		replies += len(b.after(from, to).legalMoves(false))
	}
	if replies != 1920 {
		t.Fatalf("second ply: got %d legal replies, want 1920", replies)
	}
}

func TestUndoAndIllegalPlayerMove(t *testing.T) {
	result, _, err := Run(context.Background(), Request{Action: "undo", History: []string{"b2e2", "b7e7"}})
	if err != nil || len(result.History) != 1 || result.History[0] != "b2e2" || result.Board == initialBoard().cells() {
		t.Fatalf("undo: %+v, %v", result, err)
	}
	initial, _, err := Run(context.Background(), Request{Action: "undo", History: result.History})
	if err != nil || len(initial.History) != 0 || initial.Board != initialBoard().cells() {
		t.Fatalf("second undo: %+v, %v", initial, err)
	}
	_, status, err := Run(context.Background(), Request{Action: "play", Move: "b0b2"})
	if status != 400 || err == nil {
		t.Fatalf("illegal move: got %d, %v", status, err)
	}
}

func TestSearchReadsExactRootScore(t *testing.T) {
	output := strings.Join([]string{
		"readyok",
		"info depth 10 multipv 1 score cp 20 pv b2e2 b7e7",
		"info depth 11 multipv 1 score cp 40 lowerbound pv b2e2 b7e7",
		"info depth 11 multipv 1 score cp 31 pv b2e2 b7e7",
		"bestmove b2e2 ponder b7e7",
	}, "\n")
	var input strings.Builder
	e := engine{io.Writer(&input), bufio.NewScanner(strings.NewReader(output))}
	best, lines, err := e.search(nil, 11, 1, "b2e2")
	if err != nil || best != "b2e2" || len(lines) != 1 || lines[0].Depth != 11 || lines[0].Score != 31 {
		t.Fatalf("search: %s, %+v, %v", best, lines, err)
	}
	if !strings.Contains(input.String(), "go depth 11 searchmoves b2e2") {
		t.Fatalf("missing restricted search in %q", input.String())
	}
	if steps := annotate(initialBoard(), lines[0]).Steps; len(steps) != 2 || steps[0].Piece != "C" || steps[1].Piece != "c" {
		t.Fatalf("annotated variation: %+v", steps)
	}
}
