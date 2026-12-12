// Command testdata writes story files into the Gno test files that need one,
// since tests that run in the GnoVM cannot open files.
package main

import (
	"encoding/base64"
	"fmt"
	"os"
)

func main() {
	for _, t := range []struct{ out, pkg, name, file string }{
		{"p/zm/zork_test.gno", "zm", "zorkFile", "stories/zork1.z3"},
		{"r/allalike/zork_test.gno", "allalike", "zorkFile", "stories/zork1.z3"},
	} {
		b, err := os.ReadFile(t.file)
		if err != nil {
			panic(err)
		}
		src := fmt.Sprintf("package %s\n\n// %s is %s. Written by tools/testdata.\nconst %s = \"%s\"\n",
			t.pkg, t.name, t.file, t.name, base64.StdEncoding.EncodeToString(b))
		if err := os.WriteFile(t.out, []byte(src), 0o644); err != nil {
			panic(err)
		}
	}
}
