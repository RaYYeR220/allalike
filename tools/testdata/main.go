// Command testdata writes story files into the Gno test files that need one,
// since tests that run in the GnoVM cannot open files.
package main

import (
	"encoding/base64"
	"fmt"
	"os"
)

func main() {
	write("p/zm/zork_test.gno", "zm", "zorkFile", "stories/zork1.z3")
	write("r/allalike/zork_test.gno", "allalike", "zorkFile", "stories/zork1.z3")
	write("r/allalike/glass_test.gno", "allalike", "glassFile", "stories/one-glass-short.z3")
	write("r/allalike/praxix_test.gno", "allalike", "praxixFile", "stories/praxix.z5")
}

func write(out, pkg, name, file string) {
	b, err := os.ReadFile(file)
	if err != nil {
		panic(err)
	}
	src := fmt.Sprintf("package %s\n\n// %s is %s. Written by tools/testdata.\nconst %s = \"%s\"\n",
		pkg, name, file, name, base64.StdEncoding.EncodeToString(b))
	if err := os.WriteFile(out, []byte(src), 0o644); err != nil {
		panic(err)
	}
}
