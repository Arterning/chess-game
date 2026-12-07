package practice

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"go-quick/internal/pikafishbundle"
)

type Line struct {
	Depth int      `json:"depth"`
	Kind  string   `json:"kind"`
	Score int      `json:"score"`
	Steps []Step   `json:"steps"`
	Moves []string `json:"-"`
}
type engine struct {
	input  io.Writer
	output *bufio.Scanner
}

func (e engine) send(s string) error { _, err := fmt.Fprintln(e.input, s); return err }
func (e engine) until(prefix string, receive func(string)) (string, error) {
	for e.output.Scan() {
		line := strings.TrimSpace(e.output.Text())
		if line == prefix || strings.HasPrefix(line, prefix+" ") {
			return line, nil
		}
		if receive != nil {
			receive(line)
		}
	}
	return "", fmt.Errorf("Pikafish 提前退出，请检查引擎及 NNUE 权重文件")
}
func withEngine(ctx context.Context, run func(engine) error) error {
	path := strings.TrimSpace(os.Getenv("PIKAFISH_PATH"))
	if path == "" {
		embeddedPath, err := pikafishbundle.Path()
		if err != nil {
			return fmt.Errorf("无法准备内置 Pikafish：%w", err)
		}
		path = embeddedPath
		if path == "" {
			path = "pikafish"
		}
	}
	path, err := exec.LookPath(path)
	if err != nil {
		return fmt.Errorf("找不到 Pikafish，请设置 PIKAFISH_PATH 为引擎的完整路径")
	}
	path, err = filepath.Abs(path)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, path)
	configureEngineProcess(cmd)
	cmd.Dir = filepath.Dir(path)
	cmd.Stderr = os.Stderr
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	defer out.Close()
	if err = cmd.Start(); err != nil {
		return fmt.Errorf("无法启动 Pikafish：%w", err)
	}
	defer func() { _ = cmd.Process.Kill(); _ = cmd.Wait() }()
	e := engine{in, bufio.NewScanner(out)}
	if err = e.send("uci"); err != nil {
		return err
	}
	if _, err = e.until("uciok", nil); err != nil {
		return err
	}
	err = run(e)
	if ctx.Err() != nil {
		return fmt.Errorf("Pikafish 分析超时或已取消")
	}
	return err
}
func (e engine) search(history []string, depth, count int, move string) (string, []Line, error) {
	if err := e.send(fmt.Sprintf("setoption name MultiPV value %d", count)); err != nil {
		return "", nil, err
	}
	if err := e.send("isready"); err != nil {
		return "", nil, err
	}
	if _, err := e.until("readyok", nil); err != nil {
		return "", nil, err
	}
	position := "position startpos"
	if len(history) > 0 {
		position += " moves " + strings.Join(history, " ")
	}
	if err := e.send(position); err != nil {
		return "", nil, err
	}
	goCommand := fmt.Sprintf("go depth %d", depth)
	if move != "" {
		goCommand += " searchmoves " + move
	}
	if err := e.send(goCommand); err != nil {
		return "", nil, err
	}
	byRank := map[int]Line{}
	best, err := e.until("bestmove", func(raw string) {
		rank, line, ok := parseLine(raw)
		if ok && line.Depth >= byRank[rank].Depth {
			byRank[rank] = line
		}
	})
	if err != nil {
		return "", nil, err
	}
	fields := strings.Fields(best)
	if len(fields) < 2 {
		return "", nil, fmt.Errorf("Pikafish 没有返回走法")
	}
	lines := []Line{}
	for rank := 1; rank <= count; rank++ {
		if line, ok := byRank[rank]; ok && line.Depth == byRank[1].Depth {
			lines = append(lines, line)
		}
	}
	return fields[1], lines, nil
}
func parseLine(raw string) (int, Line, bool) {
	var line Line
	fields := strings.Fields(raw)
	if len(fields) < 3 || fields[0] != "info" || fields[1] != "depth" {
		return 0, line, false
	}
	rank := 1
	for i := 1; i+1 < len(fields); i++ {
		switch fields[i] {
		case "depth":
			line.Depth, _ = strconv.Atoi(fields[i+1])
		case "multipv":
			rank, _ = strconv.Atoi(fields[i+1])
		case "lowerbound", "upperbound":
			return 0, line, false
		case "score":
			if i+2 >= len(fields) {
				return 0, line, false
			}
			value, err := strconv.Atoi(fields[i+2])
			if err != nil {
				return 0, line, false
			}
			line.Kind, line.Score = fields[i+1], value
			i += 2
		case "pv":
			line.Moves = fields[i+1:]
			return rank, line, rank > 0 && line.Depth > 0 && (line.Kind == "cp" || line.Kind == "mate")
		}
	}
	return 0, line, false
}
