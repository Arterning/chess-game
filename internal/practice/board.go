package practice

import (
	"fmt"
	"strings"
)

type board [90]byte

func initialBoard() board {
	var b board
	for y, row := range strings.Split("rnbakabnr/........./.c.....c./p.p.p.p.p/........./........./P.P.P.P.P/.C.....C./........./RNBAKABNR", "/") {
		for x := range row {
			if row[x] != '.' {
				b[y*9+x] = row[x]
			}
		}
	}
	return b
}

func red(piece byte) bool { return piece >= 'A' && piece <= 'Z' }

func squares(move string) (int, int, bool) {
	if len(move) != 4 {
		return 0, 0, false
	}
	for i := 0; i < 4; i += 2 {
		if move[i] < 'a' || move[i] > 'i' || move[i+1] < '0' || move[i+1] > '9' {
			return 0, 0, false
		}
	}
	index := func(i int) int { return int('9'-move[i+1])*9 + int(move[i]-'a') }
	return index(0), index(2), true
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func sign(n int) int {
	if n == 0 {
		return 0
	}
	return n / abs(n)
}

func (b board) reaches(from, to int) bool {
	piece := b[from]
	if piece == 0 || from == to {
		return false
	}
	x, y := from%9, from/9
	tx, ty := to%9, to/9
	dx, dy := tx-x, ty-y
	forward, home := 1, ty <= 4
	if red(piece) {
		forward, home = -1, ty >= 5
	}
	palace := tx >= 3 && tx <= 5 && home && (ty <= 2 || ty >= 7)
	switch piece | 32 {
	case 'p':
		crossed := y >= 5
		if red(piece) {
			crossed = y <= 4
		}
		return dx == 0 && dy == forward || crossed && dy == 0 && abs(dx) == 1
	case 'a':
		return palace && abs(dx) == 1 && abs(dy) == 1
	case 'b':
		return home && abs(dx) == 2 && abs(dy) == 2 && b[(y+dy/2)*9+x+dx/2] == 0
	case 'n':
		if abs(dx) == 2 && abs(dy) == 1 {
			return b[y*9+x+dx/2] == 0
		}
		return abs(dx) == 1 && abs(dy) == 2 && b[(y+dy/2)*9+x] == 0
	case 'k', 'r', 'c':
		if piece|32 == 'k' && palace && abs(dx)+abs(dy) == 1 {
			return true
		}
		if dx != 0 && dy != 0 {
			return false
		}
		step := sign(dx) + 9*sign(dy)
		blockers := 0
		for i := from + step; i != to; i += step {
			if b[i] != 0 {
				blockers++
			}
		}
		switch piece | 32 {
		case 'k':
			return dx == 0 && b[to]|32 == 'k' && blockers == 0
		case 'c':
			if b[to] != 0 {
				return blockers == 1
			}
		}
		return blockers == 0
	}
	return false
}

func (b board) inCheck(side bool) bool {
	king := byte('k')
	if side {
		king = 'K'
	}
	for target, piece := range b {
		if piece == king {
			for from, attacker := range b {
				if attacker != 0 && red(attacker) != side && b.reaches(from, target) {
					return true
				}
			}
			return false
		}
	}
	return true
}

func (b board) legal(from, to int, side bool) bool {
	if b[from] == 0 || red(b[from]) != side || b[to]|32 == 'k' ||
		b[to] != 0 && red(b[to]) == side || !b.reaches(from, to) {
		return false
	}
	return !b.after(from, to).inCheck(side)
}

func (b board) after(from, to int) board {
	b[to], b[from] = b[from], 0
	return b
}

func (b board) legalMoves(side bool) []string {
	moves := []string{}
	for from, piece := range b {
		if piece == 0 || red(piece) != side {
			continue
		}
		for to := range b {
			if b.legal(from, to, side) {
				moves = append(moves, string([]byte{byte(from%9) + 'a', '9' - byte(from/9), byte(to%9) + 'a', '9' - byte(to/9)}))
			}
		}
	}
	return moves
}

func replay(moves []string) (board, error) {
	b := initialBoard()
	for i, move := range moves {
		from, to, ok := squares(move)
		if !ok || !b.legal(from, to, i%2 == 0) {
			return b, fmt.Errorf("第 %d 着不合法", i+1)
		}
		b = b.after(from, to)
	}
	return b, nil
}

func (b board) cells() string {
	row := make([]byte, len(b))
	for i, piece := range b {
		row[i] = piece
		if piece == 0 {
			row[i] = '.'
		}
	}
	return string(row)
}
