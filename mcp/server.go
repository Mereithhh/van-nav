package mcp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"
	"github.com/mereith/nav/internal/release"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
)

var ServerVersion = release.Current

const (
	ServerName = "van-nav"

	ProtocolVersion = "2025-03-26"
)

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type toolDefinition struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type callToolParams struct {
	Name      string         `json:"name"`
	Arguments map[string]any `json:"arguments"`
}

type toolContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type callToolResult struct {
	Content []toolContent `json:"content"`
	IsError bool          `json:"isError,omitempty"`
}

func toolDefinitions() []toolDefinition {
	return []toolDefinition{
		{
			Name:        "list_tools",
			Description: "List navigation tools/bookmarks in Van Nav. Optionally filter by category, keyword query, or hidden status.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"catelog":        map[string]any{"type": "string", "description": "Filter by exact category name"},
					"tag":            map[string]any{"type": "string", "description": "Filter by tag name"},
					"query":          map[string]any{"type": "string", "description": "Optional substring search across name, url, internalUrl, desc, catelog, tags, shortCode"},
					"include_hidden": map[string]any{"type": "boolean", "description": "Include hidden tools and tools in hidden categories (default true)"},
				},
			},
		},
		{
			Name:        "search_tools",
			Description: "Search navigation tools by keyword across name, URL, internal URL, description, and category.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"query"},
				"properties": map[string]any{
					"query":          map[string]any{"type": "string", "description": "Keyword to search"},
					"include_hidden": map[string]any{"type": "boolean", "description": "Include hidden tools (default true)"},
				},
			},
		},
		{
			Name:        "add_tool",
			Description: "Add a new tool/bookmark to Van Nav. Auto-creates the category if it does not exist.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"name", "url", "catelog"},
				"properties": map[string]any{
					"name":         map[string]any{"type": "string", "description": "Display name"},
					"url":          map[string]any{"type": "string", "description": "Primary URL"},
					"internal_url": map[string]any{"type": "string", "description": "Optional LAN/internal URL"},
					"catelog":      map[string]any{"type": "string", "description": "Category name or slash-separated path like Dev/Cloud"},
					"catelog_id":   map[string]any{"type": "integer", "description": "Optional explicit category ID"},
					"tags":         map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Optional list of tags"},
					"desc":         map[string]any{"type": "string", "description": "Short description"},
					"logo":         map[string]any{"type": "string", "description": "Logo URL or data: URI (leave empty to auto-fetch asynchronously)"},
					"short_code":   map[string]any{"type": "string", "description": "Optional custom shortlink slug (/s/<short_code>)"},
					"open_mode":    map[string]any{"type": "string", "enum": []string{"default", "blank", "self", "iframe"}, "description": "Link opening behavior"},
					"sort":         map[string]any{"type": "integer", "description": "Sort priority (smaller appears first, default 0)"},
					"hide":         map[string]any{"type": "boolean", "description": "Hide from unauthenticated visitors"},
				},
			},
		},
		{
			Name:        "update_tool",
			Description: "Partially or fully update an existing tool by ID. Omitted fields keep their current values.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"id"},
				"properties": map[string]any{
					"id":           map[string]any{"type": "integer", "description": "Tool ID"},
					"name":         map[string]any{"type": "string"},
					"url":          map[string]any{"type": "string"},
					"internal_url": map[string]any{"type": "string"},
					"catelog":      map[string]any{"type": "string"},
					"catelog_id":   map[string]any{"type": "integer"},
					"tags":         map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
					"desc":         map[string]any{"type": "string"},
					"logo":         map[string]any{"type": "string"},
					"short_code":   map[string]any{"type": "string"},
					"open_mode":    map[string]any{"type": "string", "enum": []string{"default", "blank", "self", "iframe"}},
					"sort":         map[string]any{"type": "integer"},
					"hide":         map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "delete_tool",
			Description: "Delete a tool/bookmark by ID and clean up its orphaned cached logo.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"id"},
				"properties": map[string]any{
					"id": map[string]any{"type": "integer", "description": "Tool ID to delete"},
				},
			},
		},
		{
			Name:        "list_catelogs",
			Description: "List all categories in Van Nav along with the tool count in each category.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"include_hidden": map[string]any{"type": "boolean", "description": "Include hidden categories (default true)"},
				},
			},
		},
		{
			Name:        "manage_catelog",
			Description: "Create, update, or delete a category in Van Nav.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"action"},
				"properties": map[string]any{
					"action":    map[string]any{"type": "string", "enum": []string{"create", "update", "delete"}},
					"id":        map[string]any{"type": "integer", "description": "Category ID (required for update/delete)"},
					"name":      map[string]any{"type": "string", "description": "Category name (required for create/update)"},
					"parent_id": map[string]any{"type": "integer", "description": "Optional parent category ID for nested categories (0 for root)"},
					"sort":      map[string]any{"type": "integer", "description": "Sort order"},
					"hide":      map[string]any{"type": "boolean", "description": "Hide category from unauthenticated visitors"},
				},
			},
		},
		{
			Name:        "check_dead_links",
			Description: "Concurrently probe HTTP/HTTPS reachability of tools in Van Nav and report dead or alive links.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"catelog":         map[string]any{"type": "string", "description": "Optional category filter"},
					"tool_ids":        map[string]any{"type": "array", "items": map[string]any{"type": "integer"}, "description": "Optional specific tool IDs"},
					"timeout_seconds": map[string]any{"type": "integer", "description": "Per-request timeout in seconds (1-30, default 6)"},
					"only_dead":       map[string]any{"type": "boolean", "description": "Return only dead/broken links in results list (default false)"},
				},
			},
		},
		{
			Name:        "import_bookmarks_html",
			Description: "Import Chrome/Edge/Firefox/Safari Netscape HTML bookmarks into Van Nav, preserving nested folder hierarchy as multi-level categories.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"html"},
				"properties": map[string]any{
					"html":          map[string]any{"type": "string", "description": "Raw Netscape Bookmark HTML document"},
					"root_catelog":  map[string]any{"type": "string", "description": "Optional parent category name to place imported folders under"},
					"dedupe_by_url": map[string]any{"type": "boolean", "description": "Skip bookmarks whose URL already exists (default true)"},
					"hide_imported": map[string]any{"type": "boolean", "description": "Hide imported bookmarks and categories (default false)"},
				},
			},
		},
		{
			Name:        "get_sync_state",
			Description: "Return current bookmark sync revision, entity counts, and server timestamp.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
		},
	}
}

func jsonTextResult(v any) callToolResult {
	b, _ := json.MarshalIndent(v, "", "  ")
	return callToolResult{
		Content: []toolContent{{Type: "text", Text: string(b)}},
	}
}

func errToolResult(msg string) callToolResult {
	return callToolResult{
		Content: []toolContent{{Type: "text", Text: msg}},
		IsError: true,
	}
}

func argString(args map[string]any, key string) (string, bool) {
	v, ok := args[key]
	if !ok || v == nil {
		return "", false
	}
	s, ok := v.(string)
	return s, ok
}

func argBool(args map[string]any, key string, def bool) (bool, bool) {
	v, ok := args[key]
	if !ok || v == nil {
		return def, false
	}
	b, ok := v.(bool)
	if !ok {
		return def, false
	}
	return b, true
}

func argInt(args map[string]any, key string) (int, bool) {
	v, ok := args[key]
	if !ok || v == nil {
		return 0, false
	}
	switch n := v.(type) {
	case float64:
		return int(n), true
	case int:
		return n, true
	case json.Number:
		i, err := n.Int64()
		return int(i), err == nil
	default:
		return 0, false
	}
}

func argStringSlice(args map[string]any, key string) ([]string, bool) {
	v, ok := args[key]
	if !ok || v == nil {
		return nil, false
	}
	raw, ok := v.([]any)
	if !ok {
		return nil, false
	}
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		if s, ok := item.(string); ok {
			out = append(out, s)
		}
	}
	return out, true
}

func executeTool(name string, args map[string]any) callToolResult {
	if args == nil {
		args = map[string]any{}
	}
	switch name {
	case "list_tools":
		cat, _ := argString(args, "catelog")
		tag, _ := argString(args, "tag")
		query, _ := argString(args, "query")
		includeHidden, _ := argBool(args, "include_hidden", true)
		tools := service.SearchToolsWithTag(query, cat, tag, includeHidden)
		return jsonTextResult(map[string]any{"count": len(tools), "tools": tools})

	case "search_tools":
		query, _ := argString(args, "query")
		includeHidden, _ := argBool(args, "include_hidden", true)
		tools := service.SearchTools(query, "", includeHidden)
		return jsonTextResult(map[string]any{"query": query, "count": len(tools), "tools": tools})

	case "add_tool":
		n, _ := argString(args, "name")
		u, _ := argString(args, "url")
		iu, _ := argString(args, "internal_url")
		cat, _ := argString(args, "catelog")
		tags, _ := argStringSlice(args, "tags")
		desc, _ := argString(args, "desc")
		logo, _ := argString(args, "logo")
		shortCode, _ := argString(args, "short_code")
		openMode, _ := argString(args, "open_mode")
		sortVal, _ := argInt(args, "sort")
		hideVal, _ := argBool(args, "hide", false)
		var catIdPtr *int
		if cid, ok := argInt(args, "catelog_id"); ok && cid > 0 {
			catIdPtr = &cid
		}
		if n == "" || (u == "" && iu == "") {
			return errToolResult("name and at least one of url or internal_url are required")
		}
		dto := types.AddToolDto{
			Name:        n,
			Url:         u,
			InternalUrl: iu,
			Catelog:     cat,
			CatelogId:   catIdPtr,
			Tags:        tags,
			Desc:        desc,
			Logo:        logo,
			ShortCode:   shortCode,
			OpenMode:    openMode,
			Sort:        sortVal,
			Hide:        hideVal,
		}
		id, err := service.AddTool(dto)
		if err != nil {
			return errToolResult(err.Error())
		}
		if logo == "" {
			target := u
			if target == "" {
				target = iu
			}
			service.LazyFetchLogoAsync(target, id)
		}
		return jsonTextResult(map[string]any{"id": id, "name": n, "url": u, "catelog": cat, "tags": tags, "shortCode": shortCode})

	case "update_tool":
		id, ok := argInt(args, "id")
		if !ok || id <= 0 {
			return errToolResult("valid integer id is required")
		}
		existing, err := service.GetToolById(id)
		if err != nil {
			return errToolResult(fmt.Sprintf("tool %d not found: %v", id, err))
		}
		dto := types.UpdateToolDto{
			Id:          existing.Id,
			Name:        existing.Name,
			Url:         existing.Url,
			InternalUrl: existing.InternalUrl,
			Logo:        existing.Logo,
			Catelog:     existing.Catelog,
			CatelogId:   existing.CatelogId,
			Tags:        existing.Tags,
			Desc:        existing.Desc,
			Sort:        existing.Sort,
			Hide:        existing.Hide,
			ShortCode:   existing.ShortCode,
			OpenMode:    existing.OpenMode,
		}
		if v, ok := argString(args, "name"); ok {
			dto.Name = v
		}
		if v, ok := argString(args, "url"); ok {
			dto.Url = v
		}
		if v, ok := argString(args, "internal_url"); ok {
			dto.InternalUrl = v
		}
		if v, ok := argString(args, "catelog"); ok {
			dto.Catelog = v
		}
		if v, ok := argInt(args, "catelog_id"); ok {
			if v > 0 {
				cid := v
				dto.CatelogId = &cid
			} else {
				dto.CatelogId = nil
			}
		}
		if v, ok := argStringSlice(args, "tags"); ok {
			dto.Tags = v
		}
		if v, ok := argString(args, "desc"); ok {
			dto.Desc = v
		}
		if v, ok := argString(args, "logo"); ok {
			dto.Logo = v
		}
		if v, ok := argString(args, "short_code"); ok {
			dto.ShortCode = v
		}
		if v, ok := argString(args, "open_mode"); ok {
			dto.OpenMode = v
		}
		if v, ok := argInt(args, "sort"); ok {
			dto.Sort = v
		}
		if v, ok := argBool(args, "hide", existing.Hide); ok {
			dto.Hide = v
		}
		if err := service.UpdateTool(dto); err != nil {
			return errToolResult(err.Error())
		}
		return jsonTextResult(map[string]any{"updated": true, "tool": dto})

	case "delete_tool":
		id, ok := argInt(args, "id")
		if !ok || id <= 0 {
			return errToolResult("valid integer id is required")
		}
		if err := service.DeleteTool(id); err != nil {
			return errToolResult(err.Error())
		}
		return jsonTextResult(map[string]any{"deleted": true, "id": id})

	case "list_catelogs":
		includeHidden, _ := argBool(args, "include_hidden", true)
		cates := service.GetAllCatelog()
		tools := service.GetAllTool()
		counts := make(map[string]int)
		for _, t := range tools {
			counts[t.Catelog]++
		}
		out := make([]map[string]any, 0, len(cates))
		for _, c := range cates {
			if !includeHidden && c.Hide {
				continue
			}
			out = append(out, map[string]any{
				"id":        c.Id,
				"name":      c.Name,
				"parentId":  c.ParentId,
				"sort":      c.Sort,
				"hide":      c.Hide,
				"toolCount": counts[c.Name],
			})
		}
		return jsonTextResult(map[string]any{"count": len(out), "catelogs": out})

	case "manage_catelog":
		action, _ := argString(args, "action")
		switch action {
		case "create":
			n, _ := argString(args, "name")
			sortVal, _ := argInt(args, "sort")
			hideVal, _ := argBool(args, "hide", false)
			var parentPtr *int
			if pid, ok := argInt(args, "parent_id"); ok && pid > 0 {
				parentPtr = &pid
			}
			id, err := service.AddCatelog(types.AddCatelogDto{Name: n, ParentId: parentPtr, Sort: sortVal, Hide: hideVal})
			if err != nil {
				return errToolResult(err.Error())
			}
			return jsonTextResult(map[string]any{"action": "create", "id": id, "name": n, "parentId": parentPtr})
		case "update":
			id, ok := argInt(args, "id")
			n, _ := argString(args, "name")
			if !ok || id <= 0 || n == "" {
				return errToolResult("id and name are required for update")
			}
			sortVal, _ := argInt(args, "sort")
			hideVal, _ := argBool(args, "hide", false)
			var parentPtr *int
			if pid, ok := argInt(args, "parent_id"); ok && pid > 0 {
				parentPtr = &pid
			}
			if err := service.UpdateCatelog(types.UpdateCatelogDto{Id: id, Name: n, ParentId: parentPtr, Sort: sortVal, Hide: hideVal}); err != nil {
				return errToolResult(err.Error())
			}
			return jsonTextResult(map[string]any{"action": "update", "id": id, "name": n, "parentId": parentPtr})
		case "delete":
			id, ok := argInt(args, "id")
			if !ok || id <= 0 {
				return errToolResult("id is required for delete")
			}
			if err := service.DeleteCatelog(id); err != nil {
				return errToolResult(err.Error())
			}
			return jsonTextResult(map[string]any{"action": "delete", "id": id})
		default:
			return errToolResult("action must be one of: create, update, delete")
		}

	case "check_dead_links":
		cat, _ := argString(args, "catelog")
		timeoutSec, _ := argInt(args, "timeout_seconds")
		onlyDead, _ := argBool(args, "only_dead", false)
		var toolIds []int
		if rawIds, ok := args["tool_ids"].([]any); ok {
			for _, item := range rawIds {
				if f, ok := item.(float64); ok {
					toolIds = append(toolIds, int(f))
				}
			}
		}
		results := service.CheckToolLinks(cat, toolIds, timeoutSec)
		alive, dead := 0, 0
		filtered := make([]types.LinkCheckResult, 0, len(results))
		for _, r := range results {
			if r.Alive {
				alive++
				if !onlyDead {
					filtered = append(filtered, r)
				}
			} else {
				dead++
				filtered = append(filtered, r)
			}
		}
		return jsonTextResult(map[string]any{
			"total":   len(results),
			"alive":   alive,
			"dead":    dead,
			"results": filtered,
		})

	case "import_bookmarks_html":
		rawHTML, _ := argString(args, "html")
		rootCat, _ := argString(args, "root_catelog")
		dedupe, _ := argBool(args, "dedupe_by_url", true)
		hideImported, _ := argBool(args, "hide_imported", false)
		res, err := service.ImportBookmarksHTML(types.BookmarkImportRequestDto{
			Html:         rawHTML,
			RootCatelog:  rootCat,
			DedupeByUrl:  dedupe,
			HideImported: hideImported,
		})
		if err != nil {
			return errToolResult(err.Error())
		}
		return jsonTextResult(res)

	case "get_sync_state":
		return jsonTextResult(service.GetSyncState())

	default:
		return errToolResult(fmt.Sprintf("unknown tool: %s", name))
	}
}

// HandleRPC processes a single JSON-RPC 2.0 request. Returns (response, isNotification).
func HandleRPC(req rpcRequest) (*rpcResponse, bool) {
	isNotif := len(req.ID) == 0 || string(req.ID) == "null"

	switch req.Method {
	case "initialize":
		return &rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": ProtocolVersion,
				"capabilities": map[string]any{
					"tools": map[string]any{"listChanged": false},
				},
				"serverInfo": map[string]any{
					"name":    ServerName,
					"version": ServerVersion,
				},
			},
		}, false

	case "notifications/initialized", "notifications/cancelled":
		return nil, true

	case "ping":
		return &rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  map[string]any{},
		}, false

	case "tools/list":
		return &rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"tools": toolDefinitions(),
			},
		}, false

	case "tools/call":
		var p callToolParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return &rpcResponse{
				JSONRPC: "2.0",
				ID:      req.ID,
				Error:   &rpcError{Code: -32602, Message: "invalid params: " + err.Error()},
			}, false
		}
		res := executeTool(p.Name, p.Arguments)
		return &rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  res,
		}, false

	default:
		if isNotif {
			return nil, true
		}
		return &rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32601, Message: "method not found: " + req.Method},
		}, false
	}
}

// GinHandler serves MCP Streamable HTTP on /mcp (protected by JWT/API Token middleware).
func GinHandler(c *gin.Context) {
	if c.Request.Method == http.MethodDelete {
		c.Status(http.StatusOK)
		return
	}
	if c.Request.Method == http.MethodGet {
		c.JSON(http.StatusOK, gin.H{
			"name":            ServerName,
			"version":         ServerVersion,
			"protocolVersion": ProtocolVersion,
			"transport":       "streamable-http",
			"tools":           len(toolDefinitions()),
		})
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 4*1024*1024))
	if err != nil {
		c.JSON(http.StatusBadRequest, rpcResponse{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32700, Message: "failed to read body"},
		})
		return
	}

	// Support JSON-RPC batch or single message
	trimmed := string(body)
	if len(trimmed) > 0 && trimmed[0] == '[' {
		var reqs []rpcRequest
		if err := json.Unmarshal(body, &reqs); err != nil {
			c.JSON(http.StatusBadRequest, rpcResponse{
				JSONRPC: "2.0",
				Error:   &rpcError{Code: -32700, Message: "parse error: " + err.Error()},
			})
			return
		}
		resps := make([]rpcResponse, 0, len(reqs))
		for _, r := range reqs {
			if resp, notif := HandleRPC(r); !notif && resp != nil {
				resps = append(resps, *resp)
			}
		}
		if len(resps) == 0 {
			c.Status(http.StatusAccepted)
			return
		}
		c.JSON(http.StatusOK, resps)
		return
	}

	var req rpcRequest
	if err := json.Unmarshal(body, &req); err != nil {
		c.JSON(http.StatusBadRequest, rpcResponse{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32700, Message: "parse error: " + err.Error()},
		})
		return
	}
	resp, notif := HandleRPC(req)
	if notif || resp == nil {
		c.Status(http.StatusAccepted)
		return
	}
	c.JSON(http.StatusOK, resp)
}

// RunStdio serves MCP over stdin/stdout line-delimited JSON-RPC 2.0 (--mcp-stdio).
func RunStdio() error {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	enc := json.NewEncoder(os.Stdout)

	for scanner.Scan() {
		line := scanner.Bytes()
		if len(line) == 0 {
			continue
		}
		var req rpcRequest
		if err := json.Unmarshal(line, &req); err != nil {
			_ = enc.Encode(rpcResponse{
				JSONRPC: "2.0",
				Error:   &rpcError{Code: -32700, Message: "parse error: " + err.Error()},
			})
			continue
		}
		if resp, notif := HandleRPC(req); !notif && resp != nil {
			if err := enc.Encode(resp); err != nil {
				return err
			}
		}
	}
	return scanner.Err()
}
