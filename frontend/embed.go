// Package frontend embeds the static export of the Next.js site.
//
// The page build writes it to frontend/out. A placeholder frontend/out/.keep
// is committed so that Go builds and vets before the pages have been built;
// such a binary starts, but has no pages to serve. Tests that read the built
// pages skip without them, and fail under CI. CI and the Docker build both
// build the pages first.
package frontend

import (
	"embed"
	"io/fs"
)

//go:embed all:out
var out embed.FS

// Dist is the contents of frontend/out.
func Dist() fs.FS {
	sub, err := fs.Sub(out, "out")
	if err != nil {
		panic(err) // "out" is embedded, so this cannot happen
	}
	return sub
}
