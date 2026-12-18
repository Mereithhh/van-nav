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

func TestPublicNavigationResolvesLegacyNamesAndExplicitIDs(t *testing.T) {
	root, child, hidden := 1, 3, 4
	cats := []types.Catelog{
		{Id: root, Name: "Root"},
		{Id: 2, Name: "Docs"},
		{Id: child, Name: "Docs", ParentId: &root},
		{Id: hidden, Name: "Private", Hide: true},
		{Id: 5, Name: "Secret", ParentId: &hidden},
		{Id: 6, Name: "Legacy"},
	}
	tools, branches := FilterPublicNavigation([]types.Tool{
		{Catelog: "Docs", CatelogId: &child},
		{Catelog: "Secret"},
		{Catelog: "Legacy"},
		{Name: "Uncategorized"},
	}, cats)
	if len(tools) != 3 || len(branches) != 3 ||
		branches[0].Id != root || branches[1].Id != child || branches[2].Id != 6 {
		t.Fatalf("unexpected guest navigation: %+v, %+v", tools, branches)
	}
}
