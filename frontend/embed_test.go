package frontend

import (
	"io/fs"
	"testing"
)

func TestDistHasPlaceholder(t *testing.T) {
	if _, err := fs.Stat(Dist(), ".keep"); err != nil {
		t.Fatal(err)
	}
}
