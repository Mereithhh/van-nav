package release

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestVersionOrder(t *testing.T) {
	if !stable.MatchString(Current) {
		t.Fatal("invalid embedded version")
	}
	for v, want := range map[string]bool{"3.10.0": true, "4.0.0": true, "v3.5.1": true, "v3.5.0": false, "3.4.10": false, "4.0.0-rc.1": false, "foo": false, "v3.5.01": false} {
		if Newer(v, "3.5.0") != want {
			t.Error(v)
		}
	}
}

func TestReleaseCache(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "" {
			t.Error("leaked credentials")
		}
		fmt.Fprintf(w, `{"tag_name":"v3.10.0","prerelease":%t}`, r.URL.Path == "/preview")
	}))
	defer server.Close()
	checker := NewChecker(server.URL)
	for _, manual := range []bool{false, false, true} {
		if got, err := checker.Latest(manual); err != nil || got != "3.10.0" {
			t.Fatal(got, err)
		}
	}
	if calls.Load() != 1 {
		t.Fatal("cache bypassed")
	}
	if _, err := NewChecker(server.URL + "/preview").Latest(false); err == nil {
		t.Fatal("accepted prerelease")
	}
}
