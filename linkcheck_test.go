package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
)

func TestLinkCheckRedirects(t *testing.T) {
	srv, token := setupTestServer(t)
	dest := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/start":
			if strings.Contains(r.Referer(), "private-source") {
				t.Error("cross-origin redirect leaked the source URL")
			}
			http.SetCookie(w, &http.Cookie{Name: "visit", Value: "ok", Secure: true})
			http.Redirect(w, r, "/end?session=private", http.StatusFound)
		case "/end":
			if _, err := r.Cookie("visit"); err != nil {
				http.NotFound(w, r)
			}
		case "/offline":
			panic(http.ErrAbortHandler)
		case "/loop":
			http.Redirect(w, r, "/loop", http.StatusTemporaryRedirect)
		case "/invalid":
			w.Header().Set("Location", "/%xx?session=private")
			w.WriteHeader(http.StatusFound)
		default:
			http.NotFound(w, r)
		}
	}))
	defer dest.Close()
	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/timeout" {
			<-r.Context().Done()
			return
		}
		if r.URL.Path == "/non-web" {
			http.Redirect(w, r, "mailto:test@example.org", http.StatusFound)
			return
		}
		http.Redirect(w, r, dest.URL+r.URL.Path+"?session=private", http.StatusMovedPermanently)
	}))
	defer source.Close()

	host := strings.TrimPrefix(dest.URL, "https://")
	for name, address := range map[string]string{
		"multiple": source.URL + "/start?private-source",
		"bare":     host + "/start",
		"missing":  source.URL + "/missing",
		"offline":  source.URL + "/offline",
		"timeout":  source.URL + "/timeout",
		"loop":     source.URL + "/loop",
		"invalid":  source.URL + "/invalid",
		"non-web":  source.URL + "/non-web",
		"skip":     "mailto:test@example.org",
		"relative": "../path",
		"custom":   "com.example://open",
	} {
		if _, err := service.AddTool(types.AddToolDto{Name: name, Url: address}); err != nil {
			t.Fatal(err)
		}
	}
	resp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/checkLinks", token, map[string]int{"timeoutSeconds": 2})
	defer resp.Body.Close()
	var body struct {
		Data types.LinkCheckSummary
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	data := body.Data
	if data.Total != 8 || data.Alive != 2 || data.Dead != 2 || data.Unverified != 4 || len(data.Results) != 8 {
		t.Fatalf("unexpected redirect summary: %+v", data)
	}
	dead := service.SummarizeLinkChecks(data.Results, true)
	if len(dead.Results) != 2 || dead.Unverified != 4 {
		t.Fatalf("unexpected only_dead summary: %+v", dead)
	}
	for _, r := range dead.Results {
		if r.Name != "loop" && r.Name != "missing" {
			t.Errorf("unexpected deletion candidate: %+v", r)
		}
	}
	for _, r := range data.Results {
		if (r.Name != "non-web" && r.Name != "timeout" && r.RedirectHost != host) || strings.Contains(r.Error, "session=") {
			t.Errorf("unexpected redirect details: %+v", r)
		}
		switch r.Name {
		case "multiple", "bare":
			if !r.Alive || r.StatusCode != 200 {
				t.Errorf("failed to follow redirect: %+v", r)
			}
		case "missing":
			if r.Alive || r.Unverified || r.StatusCode != 404 {
				t.Errorf("expected final 404: %+v", r)
			}
		case "offline", "invalid", "non-web", "timeout", "loop":
			if r.Alive || r.Error == "" || r.Unverified != (r.Name != "loop") {
				t.Errorf("unexpected redirect failure: %+v", r)
			}
		default:
			t.Errorf("unexpected probe: %+v", r)
		}
	}
}
