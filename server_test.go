package main

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/mcp"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

func setupTestServer(t *testing.T) (*httptest.Server, string) {
	t.Helper()
	utils.DefaultLoginLimiter.Reset()
	dbPath := filepath.Join(t.TempDir(), "test.db")
	if err := database.InitDBWithPath(dbPath); err != nil {
		t.Fatalf("InitDBWithPath failed: %v", err)
	}
	t.Cleanup(func() {
		service.WaitPendingIconTasks()
		if database.DB != nil {
			_ = database.DB.Close()
		}
	})
	router := SetupRouter()
	srv := httptest.NewServer(router)
	t.Cleanup(srv.Close)

	// Login with default admin/admin
	body := `{"name":"admin","password":"admin"}`
	resp, err := http.Post(srv.URL+"/api/login", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatalf("login request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("login status = %d", resp.StatusCode)
	}
	var res struct {
		Success bool `json:"success"`
		Data    struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil || !res.Success || res.Data.Token == "" {
		t.Fatalf("unexpected login response: %+v err=%v", res, err)
	}
	return srv, res.Data.Token
}

func doJSON(t *testing.T, method, url, token string, payload any) *http.Response {
	t.Helper()
	var bodyReader *bytes.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			t.Fatalf("marshal payload: %v", err)
		}
		bodyReader = bytes.NewReader(b)
	} else {
		bodyReader = bytes.NewReader(nil)
	}
	req, err := http.NewRequest(method, url, bodyReader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do request %s %s: %v", method, url, err)
	}
	return resp
}

func TestDatabaseIdempotentInitAndLegacyMigration(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "legacy.db")

	// Seed a genuine legacy v1.x schema (nullable hide/sort, leftover nav_catelog_new from #75, no v2 columns)
	rawDB, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open raw legacy db: %v", err)
	}
	legacyStmts := []string{
		`CREATE TABLE nav_catelog (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, sort INTEGER, hide BOOLEAN);`,
		`CREATE TABLE nav_catelog_new (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, sort INTEGER, hide BOOLEAN);`,
		`INSERT INTO nav_catelog (name, sort, hide) VALUES ('LegacyCat', NULL, NULL);`,
		`CREATE TABLE nav_table (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, url TEXT, logo TEXT, catelog TEXT, desc TEXT, sort INTEGER, hide BOOLEAN);`,
		`INSERT INTO nav_table (name, url, logo, catelog, desc, sort, hide) VALUES ('OldTool', 'https://old.example.com', '', 'LegacyCat', 'desc', NULL, NULL);`,
		`CREATE TABLE nav_setting (id INTEGER PRIMARY KEY AUTOINCREMENT, favicon TEXT, title TEXT, govRecord TEXT, logo192 TEXT, logo512 TEXT, hideAdmin BOOLEAN, hideGithub BOOLEAN, jumpTargetBlank BOOLEAN);`,
		`INSERT INTO nav_setting (favicon, title, govRecord, logo192, logo512, hideAdmin, hideGithub, jumpTargetBlank) VALUES ('f.ico', 'OldNav', '', '', '', 1, 0, 1);`,
	}
	for _, stmt := range legacyStmts {
		if _, err := rawDB.Exec(stmt); err != nil {
			t.Fatalf("seed legacy stmt %q: %v", stmt, err)
		}
	}
	_ = rawDB.Close()

	// Booting v2.0 on the legacy DB must upgrade cleanly without error
	if err := database.InitDBWithPath(dbPath); err != nil {
		t.Fatalf("upgrade from legacy v1 DB failed: %v", err)
	}
	// And a second boot must remain 100% idempotent
	if err := database.InitDBWithPath(dbPath); err != nil {
		t.Fatalf("second idempotent init failed: %v", err)
	}
	t.Cleanup(func() {
		service.WaitPendingIconTasks()
		if database.DB != nil {
			_ = database.DB.Close()
		}
	})

	cats := service.GetAllCatelog()
	found := false
	for _, c := range cats {
		if c.Name == "LegacyCat" {
			found = true
			if c.Hide != false || c.Sort != 0 {
				t.Fatalf("expected LegacyCat normalized hide=false sort=0, got %+v", c)
			}
		}
	}
	if !found {
		t.Fatalf("LegacyCat not found after upgrade: %+v", cats)
	}
	if s := service.GetSetting(); s.Title != "OldNav" || !s.HideAdmin {
		t.Fatalf("expected legacy setting preserved, got %+v", s)
	}
	tools := service.GetAllTool()
	if len(tools) != 1 || tools[0].Name != "OldTool" {
		t.Fatalf("expected legacy tool preserved, got %+v", tools)
	}
}

func TestSettingsPersistence_Issue118(t *testing.T) {
	srv, token := setupTestServer(t)

	update := types.Setting{
		Title:                 "My Home Nav",
		HideAdmin:             true,
		HideGithub:            true,
		JumpTargetBlank:       false,
		DefaultTheme:          "dark",
		HideThemeSwitch:       true,
		DisableTimeBasedTheme: true,
		EnableSearchEngine:    false,
		PrivateMode:           false,
		CustomCSS:             "body { font-size: 15px; }",
		CustomHeader:          "Welcome",
		CustomFooter:          "Footer",
		FaviconFallback:       "https://icon.horse/icon/{host}",
	}
	resp := doJSON(t, http.MethodPut, srv.URL+"/api/admin/setting", token, update)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("update setting status = %d", resp.StatusCode)
	}

	got := service.GetSetting()
	if got.Title != "My Home Nav" || !got.HideAdmin || !got.HideGithub || got.JumpTargetBlank != false ||
		got.DefaultTheme != "dark" || !got.HideThemeSwitch || !got.DisableTimeBasedTheme ||
		got.EnableSearchEngine != false || got.CustomCSS != "body { font-size: 15px; }" ||
		got.CustomHeader != "Welcome" || got.CustomFooter != "Footer" ||
		got.FaviconFallback != "https://icon.horse/icon/{host}" {
		t.Fatalf("settings did not persist properly: %+v", got)
	}
}

func TestPrivateModeAndCORSMiddleware(t *testing.T) {
	srv, token := setupTestServer(t)

	// Seed a tool so we can verify visibility toggling
	if _, err := service.AddTool(types.AddToolDto{
		Name:    "Private Tool",
		Url:     "https://private.example.com",
		Catelog: "默认分类",
	}); err != nil {
		t.Fatalf("seed tool: %v", err)
	}

	// Enable private mode
	s := service.GetSetting()
	s.PrivateMode = true
	if err := service.UpdateSetting(s); err != nil {
		t.Fatalf("UpdateSetting: %v", err)
	}

	// Unauthenticated GET /api/ should report authRequired and empty tools
	resp, err := http.Get(srv.URL + "/api/")
	if err != nil {
		t.Fatalf("GET /api/: %v", err)
	}
	defer resp.Body.Close()
	if resp.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("missing CORS header, got %q", resp.Header.Get("Access-Control-Allow-Origin"))
	}
	var pub struct {
		Success bool `json:"success"`
		Data    struct {
			AuthRequired bool         `json:"authRequired"`
			Tools        []types.Tool `json:"tools"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&pub); err != nil {
		t.Fatalf("decode pub: %v", err)
	}
	if !pub.Data.AuthRequired || len(pub.Data.Tools) != 0 {
		t.Fatalf("privateMode should hide tools when logged out: %+v", pub.Data)
	}

	// Authenticated GET /api/ should return tools normally
	respAuth := doJSON(t, http.MethodGet, srv.URL+"/api/", token, nil)
	defer respAuth.Body.Close()
	var authRes struct {
		Data struct {
			AuthRequired bool         `json:"authRequired"`
			Tools        []types.Tool `json:"tools"`
		} `json:"data"`
	}
	if err := json.NewDecoder(respAuth.Body).Decode(&authRes); err != nil {
		t.Fatalf("decode authRes: %v", err)
	}
	if authRes.Data.AuthRequired || len(authRes.Data.Tools) == 0 {
		t.Fatalf("authenticated request should see tools in privateMode: %+v", authRes.Data)
	}
}

func TestToolsCRUDInternalUrlAndImgSniffing(t *testing.T) {
	srv, token := setupTestServer(t)

	// Add tool with internalUrl + data: SVG logo
	addPayload := types.AddToolDto{
		Name:        "Home Assistant",
		Url:         "https://ha.h.mereith.com",
		InternalUrl: "http://192.168.4.36:8123",
		Logo:        "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(`<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>`)),
		Catelog:     "我的家",
		Desc:        "智能家居",
		Sort:        1,
		Hide:        false,
	}
	resp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/tool", token, addPayload)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("add tool status = %d", resp.StatusCode)
	}
	var addRes struct {
		Success bool `json:"success"`
		Data    struct {
			ID int64 `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&addRes); err != nil || !addRes.Success || addRes.Data.ID == 0 {
		t.Fatalf("unexpected add response: %+v", addRes)
	}

	// Verify InternalUrl persisted
	tool, err := service.GetToolById(int(addRes.Data.ID))
	if err != nil {
		t.Fatalf("GetToolById: %v", err)
	}
	if tool.InternalUrl != "http://192.168.4.36:8123" || tool.Catelog != "我的家" {
		t.Fatalf("unexpected saved tool: %+v", tool)
	}

	// Test /api/img MIME sniffing for extensionless SVG URL (#40)
	svgRaw := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`
	_, _ = database.DB.Exec(`INSERT INTO nav_img (url, value) VALUES (?, ?)`, url.QueryEscape("https://cdn.example.com/icon?id=42"), base64.StdEncoding.EncodeToString([]byte(svgRaw)))

	imgResp, err := http.Get(srv.URL + "/api/img?url=https%3A%2F%2Fcdn.example.com%2Ficon%3Fid%3D42")
	if err != nil {
		t.Fatalf("GET /api/img: %v", err)
	}
	defer imgResp.Body.Close()
	if imgResp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/img status = %d", imgResp.StatusCode)
	}
	if ct := imgResp.Header.Get("Content-Type"); !strings.Contains(ct, "image/svg+xml") {
		t.Fatalf("expected image/svg+xml, got %q", ct)
	}

	// Missing icon returns 404 (not empty 200)
	missResp, err := http.Get(srv.URL + "/api/img?url=https://nope.example.com/missing.png")
	if err != nil {
		t.Fatalf("GET missing /api/img: %v", err)
	}
	defer missResp.Body.Close()
	if missResp.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404 on missing img, got %d", missResp.StatusCode)
	}

	// Delete tool should also delete cached logo
	_, _ = database.DB.Exec(`INSERT INTO nav_img (url, value) VALUES (?, ?)`, url.QueryEscape("https://ha.h.mereith.com/icon.png"), base64.StdEncoding.EncodeToString([]byte(svgRaw)))
	updatePayload := types.UpdateToolDto{
		Id:          int(addRes.Data.ID),
		Name:        "Home Assistant Updated",
		Url:         "https://ha.h.mereith.com",
		InternalUrl: "http://192.168.4.36:8123",
		Logo:        "https://ha.h.mereith.com/icon.png",
		Catelog:     "我的家",
		Desc:        "更新描述",
		Sort:        2,
	}
	updResp := doJSON(t, http.MethodPut, fmt.Sprintf("%s/api/admin/tool/%d", srv.URL, addRes.Data.ID), token, updatePayload)
	updResp.Body.Close()
	if updResp.StatusCode != http.StatusOK {
		t.Fatalf("update tool status = %d", updResp.StatusCode)
	}

	delResp := doJSON(t, http.MethodDelete, fmt.Sprintf("%s/api/admin/tool/%d", srv.URL, addRes.Data.ID), token, nil)
	delResp.Body.Close()
	if delResp.StatusCode != http.StatusOK {
		t.Fatalf("delete tool status = %d", delResp.StatusCode)
	}
	if _, ok := service.GetImgFromDB("https://ha.h.mereith.com/icon.png"); ok {
		t.Fatalf("expected nav_img entry to be deleted with tool")
	}
}

func TestLinkCheckerAndMCPServer(t *testing.T) {
	srv, jwtToken := setupTestServer(t)

	// Start a local mock server with one 200 endpoint and one 404 endpoint
	mockTarget := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/ok" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("ok"))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer mockTarget.Close()

	// Create an API Token and use it to talk to /mcp
	tokResp := doJSON(t, http.MethodPost, srv.URL+"/api/admin/apiToken", jwtToken, map[string]string{"name": "agent-mcp"})
	defer tokResp.Body.Close()
	var tokRes struct {
		Success bool `json:"success"`
		Data    struct {
			Value string `json:"Value"`
		} `json:"data"`
	}
	if err := json.NewDecoder(tokResp.Body).Decode(&tokRes); err != nil || !tokRes.Success || tokRes.Data.Value == "" {
		t.Fatalf("create api token failed: %+v", tokRes)
	}
	apiToken := tokRes.Data.Value

	// 1. Unauthenticated /mcp must be rejected with 401 (NOT swallowed by SPA index.html)
	unauthResp, err := http.Post(srv.URL+"/mcp", "application/json", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize"}`))
	if err != nil {
		t.Fatalf("unauth /mcp: %v", err)
	}
	unauthResp.Body.Close()
	if unauthResp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauth /mcp, got %d", unauthResp.StatusCode)
	}

	// Helper to invoke /mcp via Streamable HTTP
	callMCP := func(reqBody map[string]any) map[string]any {
		t.Helper()
		r := doJSON(t, http.MethodPost, srv.URL+"/mcp", apiToken, reqBody)
		defer r.Body.Close()
		if r.StatusCode != http.StatusOK {
			t.Fatalf("MCP %v status = %d", reqBody["method"], r.StatusCode)
		}
		var out map[string]any
		if err := json.NewDecoder(r.Body).Decode(&out); err != nil {
			t.Fatalf("decode MCP response: %v", err)
		}
		return out
	}

	// 2. initialize
	initRes := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "initialize",
		"params":  map[string]any{"protocolVersion": mcp.ProtocolVersion},
	})
	if initRes["error"] != nil {
		t.Fatalf("initialize error: %+v", initRes)
	}

	// 3. tools/list
	listRes := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/list",
	})
	toolsList := listRes["result"].(map[string]any)["tools"].([]any)
	if len(toolsList) != 10 {
		t.Fatalf("expected 10 MCP tools, got %d", len(toolsList))
	}

	// 4. add_tool (alive + dead) via MCP
	addAlive := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      3,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "add_tool",
			"arguments": map[string]any{
				"name":         "Mock Alive",
				"url":          mockTarget.URL + "/ok",
				"internal_url": mockTarget.URL + "/ok",
				"catelog":      "MCP测试",
				"desc":         "Alive endpoint",
				"logo":         "data:image/png;base64,iVBORw0KGgo=",
			},
		},
	})
	if addAlive["result"].(map[string]any)["isError"] == true {
		t.Fatalf("add_tool alive returned error: %+v", addAlive)
	}
	addDead := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      4,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "add_tool",
			"arguments": map[string]any{
				"name":    "Mock Dead",
				"url":     mockTarget.URL + "/dead",
				"catelog": "MCP测试",
				"logo":    "data:image/png;base64,iVBORw0KGgo=",
			},
		},
	})
	if addDead["result"].(map[string]any)["isError"] == true {
		t.Fatalf("add_tool dead returned error: %+v", addDead)
	}

	// 5. search_tools via MCP
	searchRes := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      5,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "search_tools",
			"arguments": map[string]any{"query": "Mock"},
		},
	})
	searchText := searchRes["result"].(map[string]any)["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(searchText, "Mock Alive") || !strings.Contains(searchText, "Mock Dead") {
		t.Fatalf("search_tools missing added tools: %s", searchText)
	}

	// 6. check_dead_links via MCP on category MCP测试
	checkRes := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      6,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "check_dead_links",
			"arguments": map[string]any{
				"catelog":   "MCP测试",
				"only_dead": false,
			},
		},
	})
	checkText := checkRes["result"].(map[string]any)["content"].([]any)[0].(map[string]any)["text"].(string)
	var checkSummary struct {
		Total int `json:"total"`
		Alive int `json:"alive"`
		Dead  int `json:"dead"`
	}
	if err := json.Unmarshal([]byte(checkText), &checkSummary); err != nil {
		t.Fatalf("unmarshal check_dead_links result: %v (%s)", err, checkText)
	}
	if checkSummary.Total != 2 || checkSummary.Alive != 1 || checkSummary.Dead != 1 {
		t.Fatalf("unexpected check_dead_links summary: %+v", checkSummary)
	}

	// 7. REST POST /api/admin/checkLinks
	restCheck := doJSON(t, http.MethodPost, srv.URL+"/api/admin/checkLinks", apiToken, map[string]any{"catelog": "MCP测试"})
	defer restCheck.Body.Close()
	if restCheck.StatusCode != http.StatusOK {
		t.Fatalf("REST checkLinks status = %d", restCheck.StatusCode)
	}

	// 8. Partial update_tool via MCP (must preserve url/catelog when only updating desc)
	tools := service.SearchTools("Mock Alive", "", true)
	if len(tools) != 1 {
		t.Fatalf("expected 1 Mock Alive tool, got %d", len(tools))
	}
	updRes := callMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      7,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "update_tool",
			"arguments": map[string]any{
				"id":   tools[0].Id,
				"desc": "Updated via MCP",
			},
		},
	})
	if updRes["result"].(map[string]any)["isError"] == true {
		t.Fatalf("update_tool error: %+v", updRes)
	}
	updated, err := service.GetToolById(tools[0].Id)
	if err != nil {
		t.Fatalf("GetToolById after MCP update: %v", err)
	}
	if updated.Desc != "Updated via MCP" || updated.Url != mockTarget.URL+"/ok" || updated.InternalUrl != mockTarget.URL+"/ok" {
		t.Fatalf("partial update_tool did not preserve fields: %+v", updated)
	}
}
