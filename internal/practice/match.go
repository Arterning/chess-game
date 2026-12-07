package practice

import "math/rand/v2"

func ValidDifficulty(difficulty string) bool {
	switch difficulty {
	case "easy", "normal", "hard":
		return true
	}
	return false
}

func matchReply(e engine, history []string, difficulty string) (string, error) {
	depth, count := 9, 1
	switch difficulty {
	case "easy":
		depth, count = 5, 4
	case "normal":
		depth, count = 8, 3
	case "hard":
		depth = 12
	}
	best, lines, err := e.search(history, depth, count, "")
	if err != nil || count == 1 || len(lines) < 2 || lines[0].Kind != "cp" {
		return best, err
	}
	// Older releases do not expose a strength option. Let Pikafish rank the
	// alternatives and vary the choice among moves that avoid a known forced loss.
	choices := []string{best}
	maxGap := 120
	if difficulty == "easy" {
		maxGap = 260
	}
	for _, line := range lines[1:] {
		if line.Kind == "cp" && lines[0].Score-line.Score <= maxGap {
			choices = append(choices, line.Moves[0])
		}
	}
	return choices[rand.IntN(len(choices))], nil
}

func ReplayBoards(history []string) ([]string, error) {
	if _, err := replay(history); err != nil {
		return nil, err
	}
	b := initialBoard()
	frames := []string{b.cells()}
	for _, move := range history {
		from, to, _ := squares(move)
		b = b.after(from, to)
		frames = append(frames, b.cells())
	}
	return frames, nil
}
