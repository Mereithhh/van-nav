package main

import (
	"net/http"
	"testing"
)

func TestUpdateAccess(t *testing.T) {
	srv, token := setupTestServer(t)
	t.Setenv("VAN_NAV_DISABLE_UPDATE_CHECK", "1")
	for _, test := range []struct {
		path, method, token string
		code                int
	}{
		{"/api/version", "GET", "", 200},
		{"/api/admin/updates", "GET", "", 401},
		{"/api/admin/updates", "GET", token, 200},
		{"/api/admin/updates", "POST", "", 401},
		{"/api/admin/updates", "POST", token, 403},
	} {
		res := doJSON(t, test.method, srv.URL+test.path, test.token, nil)
		res.Body.Close()
		if res.StatusCode != test.code {
			t.Error(test.path, res.StatusCode)
		}
		if test.code == http.StatusOK && res.Header.Get("Cache-Control") != "no-store" {
			t.Error("stale versions possible")
		}
	}
}
