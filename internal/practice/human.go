package practice

import "fmt"

// PlayHuman validates and applies exactly one move without starting the engine.
func PlayHuman(history []string, move string) (Result, error) {
	if len(history) >= 1000 {
		return Result{}, fmt.Errorf("棋谱过长")
	}
	b, err := replay(history)
	if err != nil {
		return Result{}, err
	}
	from, to, ok := squares(move)
	if !ok || !b.legal(from, to, len(history)%2 == 0) {
		return Result{}, fmt.Errorf("请选择合法走法")
	}
	next := append(append([]string{}, history...), move)
	return state(next, b.after(from, to)), nil
}
