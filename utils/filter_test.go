package utils

import (
	"testing"

	"github.com/mereith/nav/types"
)

func TestFilterHideToolsPrefersExplicitCategory(t *testing.T) {
	public, private := 1, 2
	cats := []types.Catelog{{Id: public, Name: "Docs"}, {Id: private, Name: "Docs", Hide: true}}
	tools := []types.Tool{
		{Name: "visible", Catelog: "Docs", CatelogId: &public},
		{Name: "hidden", Catelog: "Docs", CatelogId: &private},
		{Name: "ambiguous legacy tool", Catelog: "Docs"},
	}
	got := FilterHideTools(tools, cats)
	if len(got) != 1 || got[0].Name != "visible" {
		t.Fatalf("unexpected visible tools: %+v", got)
	}
}
