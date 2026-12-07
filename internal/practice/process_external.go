//go:build !windows

package practice

import "os/exec"

func configureEngineProcess(_ *exec.Cmd) {}
