package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
)

func TestV3NestedCategoriesTagsShortlinksAndCustomAdminPath(t *testing.T) {
	srv, token := setupTestServer(t)
	noRedirectClient := &http.Client{
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	// 1. Nested categories (#78)
	parentResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/catelog", token, map[string]any{
		"name": "工程研发",
		"sort": 1,
	})
	defer parentResp.Body.Close()
	if parentResp.StatusCode != http.StatusOK {
		t.Fatalf("create parent catelog failed: %d", parentResp.StatusCode)
	}
	var parentData struct {
		Data struct {
			Id int `json:"id"`
		} `json:"data"`
	}
	_ = json.NewDecoder(parentResp.Body).Decode(&parentData)
	parentId := parentData.Data.Id

	childResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/catelog", token, map[string]any{
		"name":     "云原生",
		"parentId": parentId,
		"sort":     1,
	})
	defer childResp.Body.Close()
	if childResp.StatusCode != http.StatusOK {
		t.Fatalf("create child catelog failed: %d", childResp.StatusCode)
	}
	var childData struct {
		Data struct {
			Id int `json:"id"`
		} `json:"data"`
	}
	_ = json.NewDecoder(childResp.Body).Decode(&childData)
	childId := childData.Data.Id

	// Cycle protection check
	cycleResp := doJSON(t, http.MethodPut, fmt.Sprintf("%s/api/admin/catelog/%d", srv.URL, parentId), token, map[string]any{
		"name":     "工程研发",
		"parentId": childId,
	})
	defer cycleResp.Body.Close()
	if cycleResp.StatusCode == http.StatusOK {
		t.Fatalf("expected cycle parenting to be rejected")
	}

	// 2. Multi-tags (#88) + Shortlink (#30) + OpenMode iframe (#73)
	toolResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/tool", token, map[string]any{
		"name":        "Grafana",
		"url":         "https://grafana.example.com",
		"internalUrl": "http://10.0.0.5:3000",
		"catelog":     "云原生",
		"catelogId":   childId,
		"tags":        []string{"监控", "运维", "监控"},
		"shortCode":   "graf",
		"openMode":    "iframe",
	})
	defer toolResp.Body.Close()
	if toolResp.StatusCode != http.StatusOK {
		t.Fatalf("create tool failed: %d", toolResp.StatusCode)
	}

	// Verify shortlink redirect external + internal
	r1, err := noRedirectClient.Get(srv.URL + "/s/graf")
	if err != nil {
		t.Fatalf("shortlink get failed: %v", err)
	}
	r1.Body.Close()
	if r1.StatusCode != http.StatusFound || r1.Header.Get("Location") != "https://grafana.example.com" {
		t.Fatalf("expected 302 to grafana.example.com, got %d %q", r1.StatusCode, r1.Header.Get("Location"))
	}

	r2, err := noRedirectClient.Get(srv.URL + "/s/graf?mode=internal")
	if err != nil {
		t.Fatalf("internal shortlink get failed: %v", err)
	}
	r2.Body.Close()
	if r2.StatusCode != http.StatusFound || r2.Header.Get("Location") != "http://10.0.0.5:3000" {
		t.Fatalf("expected 302 to internalUrl, got %d %q", r2.StatusCode, r2.Header.Get("Location"))
	}

	// 3. Public payload exposes deduplicated tags & v3 settings
	pubResp := doJSON(t, http.MethodGet, srv.URL+"/api/", "", nil)
	defer pubResp.Body.Close()
	var pub struct {
		Data struct {
			Tools []types.Tool `json:"tools"`
			Tags  []string     `json:"tags"`
		} `json:"data"`
	}
	_ = json.NewDecoder(pubResp.Body).Decode(&pub)
	if len(pub.Data.Tags) != 2 {
		t.Fatalf("expected 2 deduplicated tags, got %v", pub.Data.Tags)
	}

	// 4. Custom admin path (#71) + PC columns + IconMode (#119)
	s := service.GetSetting()
	s.AdminPath = "/secret-panel"
	s.GridColumns = 5
	s.IconMode = "direct"
	s.ThemePreset = "terminal"
	updResp := doJSON(t, http.MethodPut, srv.URL+"/api/admin/setting", token, s)
	defer updResp.Body.Close()
	if updResp.StatusCode != http.StatusOK {
		t.Fatalf("update setting failed: %d", updResp.StatusCode)
	}

	// Unauthenticated /admin should 404 when custom adminPath is set
	rAdmin, err := http.Get(srv.URL + "/admin")
	if err != nil {
		t.Fatalf("get /admin failed: %v", err)
	}
	rAdmin.Body.Close()
	if rAdmin.StatusCode != http.StatusNotFound {
		t.Fatalf("expected /admin to 404 with custom adminPath, got %d", rAdmin.StatusCode)
	}

	// Unauthenticated /api/ must not leak custom adminPath
	pubResp2 := doJSON(t, http.MethodGet, srv.URL+"/api/", "", nil)
	defer pubResp2.Body.Close()
	rawPub2, _ := io.ReadAll(pubResp2.Body)
	if strings.Contains(string(rawPub2), "secret-panel") {
		t.Fatalf("unauthenticated /api/ leaked custom adminPath!")
	}
}

func TestV3BookmarkHTMLImportExportAndSyncProtocol(t *testing.T) {
	srv, token := setupTestServer(t)

	// 1. Netscape HTML Import (#25)
	sampleHTML := `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Bookmarks Bar</H3>
  <DL><p>
    <DT><H3>AI</H3>
    <DL><p>
      <DT><H3>Agents</H3>
      <DL><p>
        <DT><A HREF="https://claude.ai" TAGS="llm,assistant">Claude</A>
        <DD>Anthropic Claude
      </DL><p>
    </DL><p>
  </DL><p>
</DL><p>`

	impResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/bookmarks/import-html", token, map[string]any{
		"html":        sampleHTML,
		"dedupeByUrl": true,
	})
	defer impResp.Body.Close()
	if impResp.StatusCode != http.StatusOK {
		t.Fatalf("import html failed: %d", impResp.StatusCode)
	}
	var impBody struct {
		Data types.BookmarkImportResult `json:"data"`
	}
	_ = json.NewDecoder(impResp.Body).Decode(&impBody)
	if impBody.Data.ImportedTools != 1 || impBody.Data.CreatedCatelogs != 2 {
		t.Fatalf("unexpected import result: %+v", impBody.Data)
	}

	// Export HTML round-trip
	reqExp, _ := http.NewRequest(http.MethodGet, srv.URL+"/api/admin/bookmarks/export-html", nil)
	reqExp.Header.Set("Authorization", "Bearer "+token)
	expResp, err := http.DefaultClient.Do(reqExp)
	if err != nil {
		t.Fatalf("export html request failed: %v", err)
	}
	defer expResp.Body.Close()
	expBytes, _ := io.ReadAll(expResp.Body)
	if expResp.StatusCode != http.StatusOK || !strings.Contains(string(expBytes), "https://claude.ai") {
		t.Fatalf("export html failed: %d", expResp.StatusCode)
	}

	// 2. Two-Way Sync Pull & Push
	pullResp := doJSON(t, http.MethodGet, srv.URL+"/api/admin/sync/pull?since=0", token, nil)
	defer pullResp.Body.Close()
	var pullBody struct {
		Data types.SyncPullResponse `json:"data"`
	}
	_ = json.NewDecoder(pullResp.Body).Decode(&pullBody)
	if len(pullBody.Data.Tools) != 1 || len(pullBody.Data.Catelogs) != 2 {
		t.Fatalf("unexpected pull payload: tools=%d catelogs=%d", len(pullBody.Data.Tools), len(pullBody.Data.Catelogs))
	}

	folderUuid := "ext-folder-001"
	toolUuid := "ext-tool-001"
	pushResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/sync/push", token, types.SyncPushRequestDto{
		ClientId:       "chrome-ext-test",
		BaseRevision:   pullBody.Data.Revision,
		ConflictPolicy: "newest_wins",
		Catelogs: []types.SyncCatelogMutationDto{
			{SyncUuid: folderUuid, Name: "BrowserSynced", Sort: 1, UpdatedAt: service.NowUTC()},
		},
		Tools: []types.SyncToolMutationDto{
			{
				SyncUuid:        toolUuid,
				Name:            "MDN Web Docs",
				Url:             "https://developer.mozilla.org",
				CatelogSyncUuid: &folderUuid,
				CatelogName:     "BrowserSynced",
				Tags:            []string{"docs"},
				UpdatedAt:       service.NowUTC(),
			},
		},
	})
	defer pushResp.Body.Close()
	if pushResp.StatusCode != http.StatusOK {
		t.Fatalf("sync push failed: %d", pushResp.StatusCode)
	}
	var pushBody struct {
		Data types.SyncPushResponse `json:"data"`
	}
	_ = json.NewDecoder(pushResp.Body).Decode(&pushBody)
	if pushBody.Data.AppliedCatelogs != 1 || pushBody.Data.AppliedTools != 1 {
		t.Fatalf("unexpected sync push response: %+v", pushBody.Data)
	}

	// 3. Embeddability probe (#73)
	blockedSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Frame-Options", "DENY")
		w.WriteHeader(http.StatusOK)
	}))
	defer blockedSrv.Close()

	embResp := doJSON(t, http.MethodGet, srv.URL+"/api/embed-check?url="+blockedSrv.URL, "", nil)
	defer embResp.Body.Close()
	var embBody struct {
		Data types.EmbedCheckResult `json:"data"`
	}
	_ = json.NewDecoder(embResp.Body).Decode(&embBody)
	if embBody.Data.Embeddable {
		t.Fatalf("expected X-Frame-Options DENY site to report embeddable=false")
	}

	// 4. Verify dialect validation
	if _, err := database.NormalizeDriver("mysql"); err != nil {
		t.Fatalf("expected mysql driver to be recognized: %v", err)
	}
	if _, err := database.NormalizeDriver("mariadb"); err != nil {
		t.Fatalf("expected mariadb driver to be recognized: %v", err)
	}
	if _, err := database.NormalizeDriver("oracle"); err == nil {
		t.Fatalf("expected unknown driver to fail")
	}
}

func TestIssue68PureInternalToolBatchLogoRefreshAndSettings(t *testing.T) {
	srv, token := setupTestServer(t)

	// Local mock site exposing <link rel="icon" href="/brand.svg">
	svgBody := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg>`
	mockSite := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/brand.svg" {
			w.Header().Set("Content-Type", "image/svg+xml")
			_, _ = w.Write([]byte(svgBody))
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html><html><head><link rel="icon" href="/brand.svg"></head><body>ok</body></html>`))
	}))
	defer mockSite.Close()

	// 1. Pure internal-only tool (external url left empty, #68)
	addResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/tool", token, map[string]any{
		"name":        "NAS 管理",
		"url":         "",
		"internalUrl": mockSite.URL + "/panel/index",
		"catelog":     "内网服务",
		"shortCode":   "nas",
	})
	defer addResp.Body.Close()
	if addResp.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(addResp.Body)
		t.Fatalf("expected pure internal tool to succeed, got %d %s", addResp.StatusCode, string(raw))
	}

	// Shortlink resolves to internalUrl when external url is empty
	noRedirect := &http.Client{
		CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse },
	}
	rShort, err := noRedirect.Get(srv.URL + "/s/nas")
	if err != nil {
		t.Fatalf("shortlink failed: %v", err)
	}
	rShort.Body.Close()
	if rShort.StatusCode != http.StatusFound || rShort.Header.Get("Location") != mockSite.URL+"/panel/index" {
		t.Fatalf("expected shortlink redirect to internalUrl, got %d %q", rShort.StatusCode, rShort.Header.Get("Location"))
	}

	// 2. Dead link check probes pure-internal tool with custom longer timeout (25s)
	chkResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/checkLinks", token, map[string]any{
		"timeoutSeconds": 25,
	})
	defer chkResp.Body.Close()
	var chkBody struct {
		Data struct {
			Alive int `json:"alive"`
			Total int `json:"total"`
		} `json:"data"`
	}
	_ = json.NewDecoder(chkResp.Body).Decode(&chkBody)
	if chkBody.Data.Total != 1 || chkBody.Data.Alive != 1 {
		t.Fatalf("expected pure internal tool to be checked and alive, got %+v", chkBody.Data)
	}

	// 3. Batch logo refresh (#68) scrapes deep path -> /brand.svg and caches it
	refResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/refreshLogos", token, map[string]any{
		"onlyMissing": false,
	})
	defer refResp.Body.Close()
	if refResp.StatusCode != http.StatusOK {
		t.Fatalf("refreshLogos failed: %d", refResp.StatusCode)
	}
	var refBody struct {
		Data types.RefreshLogosResult `json:"data"`
	}
	_ = json.NewDecoder(refResp.Body).Decode(&refBody)
	if refBody.Data.Updated != 1 || refBody.Data.Failed != 0 {
		t.Fatalf("expected 1 updated logo, got %+v", refBody.Data)
	}

	// 4. Default category + layoutWidth persistence (#68)
	s := service.GetSetting()
	s.DefaultCatelogId = 1
	s.LayoutWidth = "wide"
	upd := doJSON(t, http.MethodPut, srv.URL+"/api/admin/setting", token, s)
	defer upd.Body.Close()
	if upd.StatusCode != http.StatusOK {
		t.Fatalf("update setting failed: %d", upd.StatusCode)
	}
	after := service.GetSetting()
	if after.DefaultCatelogId != 1 || after.LayoutWidth != "wide" {
		t.Fatalf("expected defaultCatelogId=1 layoutWidth=wide, got %d %q", after.DefaultCatelogId, after.LayoutWidth)
	}

	// 5. Verify direct "/" serves no-cache headers and default themePreset is classic
	rHome, err := http.Get(srv.URL + "/")
	if err != nil {
		t.Fatalf("get / failed: %v", err)
	}
	rHome.Body.Close()
	if !strings.Contains(rHome.Header.Get("Cache-Control"), "no-cache") {
		t.Fatalf("expected no-cache Cache-Control on /, got %q", rHome.Header.Get("Cache-Control"))
	}
	if after.ThemePreset != "classic" {
		t.Fatalf("expected default themePreset to be classic, got %q", after.ThemePreset)
	}
}
