// Command overlay prints a `go build -overlay` file that lets the Go
// toolchain compile the pure Gno packages in place: p/zm/run.gno is presented
// to it as p/zm/run.go. Nothing is copied, so the browser and the chain
// cannot drift apart.
package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

func main() {
	root, err := filepath.Abs(".")
	if err != nil {
		panic(err)
	}
	files, err := filepath.Glob(filepath.Join(root, "p", "*", "*.gno"))
	if err != nil {
		panic(err)
	}
	replace := map[string]string{}
	for _, f := range files {
		name := strings.TrimSuffix(f, ".gno")
		if strings.HasSuffix(name, "_filetest") {
			continue
		}
		replace[name+".go"] = f
	}
	json.NewEncoder(os.Stdout).Encode(map[string]any{"Replace": replace})
}
