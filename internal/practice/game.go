package practice

import (
	"context"
	"fmt"
	"slices"
)

type Request struct {
	Action  string   `json:"action"`
	History []string `json:"history"`
	Move    string   `json:"move"`
}
type Evaluation struct {
	Depth int    `json:"depth"`
	Kind  string `json:"kind"`
	Score int    `json:"score"`
}

type Result struct {
	Evaluation *Evaluation `json:"evaluation,omitempty"`
	History    []string    `json:"history"`
	Board      string      `json:"board"`
	Legal      []string    `json:"legal"`
	Status     string      `json:"status"`
	Check      bool        `json:"check"`
	Lines      []Line      `json:"lines,omitempty"`
	Candidate  *Line       `json:"candidate,omitempty"`
}
type Step struct {
	Move    string `json:"move"`
	Piece   string `json:"piece"`
	Capture string `json:"capture,omitempty"`
	Check   bool   `json:"check"`
}

func state(history []string, b board) Result {
	side := len(history)%2 == 0
	result := Result{History: history, Board: b.cells(), Legal: b.legalMoves(side), Status: "playing", Check: b.inCheck(side)}
	if len(result.Legal) == 0 {
		result.Status = "red-win"
		if side {
			result.Status = "black-win"
		}
	}
	return result
}
func annotate(b board, line Line, redTurn bool) Line {
	line.Steps = []Step{}
	for i, move := range line.Moves {
		from, to, ok := squares(move)
		if !ok || !b.legal(from, to, (i%2 == 0) == redTurn) {
			break
		}
		step := Step{Move: move, Piece: string(b[from])}
		if b[to] != 0 {
			step.Capture = string(b[to])
		}
		b = b.after(from, to)
		step.Check = b.inCheck((i%2 != 0) == redTurn)
		line.Steps = append(line.Steps, step)
	}
	return line
}
func Run(ctx context.Context, input Request) (Result, int, error) {
	return RunWithDifficulty(ctx, input, "")
}

func RunWithDifficulty(ctx context.Context, input Request, difficulty string) (Result, int, error) {
	if len(input.History) > 1000 {
		return Result{}, 400, fmt.Errorf("棋谱过长")
	}
	history := append([]string{}, input.History...)
	b, err := replay(history)
	if err != nil {
		return Result{}, 400, err
	}
	if input.Action == "local-play" {
		position, err := PlayHuman(history, input.Move)
		if err != nil {
			return Result{}, 400, err
		}
		return position, 200, nil
	}
	if (input.Action == "undo" || input.Action == "local-undo") && len(history) > 0 {
		lastPlayerMove := len(history) - 1
		if input.Action == "undo" && lastPlayerMove%2 != 0 {
			lastPlayerMove--
		}
		history = history[:lastPlayerMove]
		b, _ = replay(history)
	}
	result := state(history, b)
	switch input.Action {
	case "state", "undo", "local-undo":
		return result, 200, nil
	case "play", "hint", "compare", "evaluate", "reply":
	default:
		return Result{}, 400, fmt.Errorf("未知的练习操作")
	}
	blackTurn := len(history)%2 != 0
	if result.Status != "playing" || (input.Action == "play" && blackTurn) || (input.Action == "reply" && !blackTurn) {
		return Result{}, 400, fmt.Errorf("当前局面无法进行此操作")
	}
	if (input.Action == "play" || input.Action == "compare") && !slices.Contains(result.Legal, input.Move) {
		return Result{}, 400, fmt.Errorf("请选择合法走法")
	}
	if input.Action == "play" {
		if len(history) >= 1000 {
			return Result{}, 400, fmt.Errorf("棋谱过长")
		}
		from, to, _ := squares(input.Move)
		b = b.after(from, to)
		history = append(history, input.Move)
		result = state(history, b)
		if result.Status != "playing" {
			return result, 200, nil
		}
	}
	err = withEngine(ctx, func(e engine) error {
		if input.Action == "evaluate" {
			_, lines, err := e.search(history, 9, 1, "")
			if err != nil {
				return err
			}
			if len(lines) == 0 {
				return fmt.Errorf("Pikafish 没有返回局面评分")
			}
			line := lines[0]
			score := line.Score
			if blackTurn {
				score = -score
			}
			result.Evaluation = &Evaluation{Depth: line.Depth, Kind: line.Kind, Score: score}
			return nil
		}
		if input.Action == "play" || input.Action == "reply" {
			best, err := matchReply(e, history, difficulty)
			if err != nil {
				return err
			}
			if best == "(none)" || best == "0000" {
				result.Status = "engine-ended"
				result.Legal = []string{}
				return nil
			}
			if !slices.Contains(result.Legal, best) {
				return fmt.Errorf("Pikafish 返回了非法走法")
			}
			from, to, _ := squares(best)
			result = state(append(history, best), b.after(from, to))
			return nil
		}
		_, lines, err := e.search(history, 11, 3, "")
		if err != nil {
			return err
		}
		if len(lines) == 0 {
			return fmt.Errorf("Pikafish 没有返回分析路线")
		}
		for _, line := range lines {
			result.Lines = append(result.Lines, annotate(b, line, !blackTurn))
		}
		if input.Action != "compare" {
			return nil
		}
		for _, line := range result.Lines {
			if line.Moves[0] == input.Move {
				result.Candidate = &line
				return nil
			}
		}
		_, candidate, err := e.search(history, lines[0].Depth, 1, input.Move)
		if err != nil {
			return err
		}
		if len(candidate) == 0 || candidate[0].Moves[0] != input.Move || candidate[0].Depth != lines[0].Depth {
			return fmt.Errorf("Pikafish 没有返回同深度的候选分析")
		}
		line := annotate(b, candidate[0], !blackTurn)
		result.Candidate = &line
		return nil
	})
	return result, 503, err
}
