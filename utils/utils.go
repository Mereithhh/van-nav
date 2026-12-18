package utils

import (
	"bytes"
	"crypto/tls"
	"database/sql"
	"encoding/base64"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"runtime/debug"
	"strings"
	"time"

	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

const (
	maxLogoBytes    = 2 * 1024 * 1024 // 2MB
	imgFetchTimeout = 8 * time.Second
)

var imgHTTPClient = &http.Client{
	Timeout: imgFetchTimeout,
	Transport: &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	},
}

func CheckErr(err error) {
	if err != nil {
		logger.LogError("捕获到错误：%s, 堆栈信息：%s", err, string(debug.Stack()))
	}
}

func CheckTxErr(err error, tx *sql.Tx) {
	if err != nil {
		logger.LogError("出现事务异常，回滚事务: %s, 堆栈信息：%s", err, string(debug.Stack()))
		if tx != nil {
			err2 := tx.Rollback()
			CheckErr(err2)
		}
	}
}

func In(target string, strArray []string) bool {
	for _, element := range strArray {
		if target == element {
			return true
		}
	}
	return false
}

// GetImgBase64FromUrl fetches an image URL with bounded timeout & size, rejecting non-2xx/HTML responses.
func GetImgBase64FromUrl(rawURL string) string {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" || (!strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://")) {
		return ""
	}
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		logger.LogError("构造图标请求失败 %s: %v", rawURL, err)
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	res, err := imgHTTPClient.Do(req)
	if err != nil {
		logger.LogError("抓取图标失败 %s: %v", rawURL, err)
		return ""
	}
	defer res.Body.Close()

	if res.StatusCode < 200 || res.StatusCode >= 300 {
		logger.LogError("抓取图标返回非 2xx (%d): %s", res.StatusCode, rawURL)
		return ""
	}

	data, err := io.ReadAll(io.LimitReader(res.Body, maxLogoBytes+1))
	if err != nil || len(data) == 0 || len(data) > maxLogoBytes {
		return ""
	}

	// Reject HTML error pages mistakenly served with 200
	trimmed := bytes.TrimSpace(data)
	lowerPrefix := strings.ToLower(string(trimmed[:min(len(trimmed), 64)]))
	if strings.HasPrefix(lowerPrefix, "<!doctype html") || strings.HasPrefix(lowerPrefix, "<html") {
		return ""
	}

	return base64.StdEncoding.EncodeToString(data)
}

// DetectImageMIME sniffs actual decoded image bytes first, falling back to URL path extension.
func DetectImageMIME(data []byte, rawURL string) string {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) > 0 {
		prefix := strings.ToLower(string(trimmed[:min(len(trimmed), 256)]))
		if strings.HasPrefix(prefix, "<svg") || (strings.HasPrefix(prefix, "<?xml") && strings.Contains(prefix, "<svg")) || strings.Contains(prefix, "<svg ") {
			return "image/svg+xml"
		}
		if len(data) >= 4 && data[0] == 0x00 && data[1] == 0x00 && data[2] == 0x01 && data[3] == 0x00 {
			return "image/x-icon"
		}
		if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}) {
			return "image/png"
		}
		if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
			return "image/jpeg"
		}
		if len(data) >= 6 && (bytes.HasPrefix(data, []byte("GIF87a")) || bytes.HasPrefix(data, []byte("GIF89a"))) {
			return "image/gif"
		}
		if len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
			return "image/webp"
		}
		detected := http.DetectContentType(data)
		if strings.HasPrefix(detected, "image/") {
			return detected
		}
	}

	if parsed, err := url.Parse(rawURL); err == nil {
		ext := strings.ToLower(path.Ext(parsed.Path))
		switch ext {
		case ".svg":
			return "image/svg+xml"
		case ".png":
			return "image/png"
		case ".jpg", ".jpeg":
			return "image/jpeg"
		case ".webp":
			return "image/webp"
		case ".gif":
			return "image/gif"
		case ".ico":
			return "image/x-icon"
		}
	}
	return "image/png"
}

func PathExistsOrCreate(dirPath string) {
	if _, err := os.Stat(dirPath); err == nil {
		return
	}
	_ = os.MkdirAll(dirPath, os.ModePerm)
}

func GenerateId() int {
	return int(time.Now().Unix())
}

func hiddenCatelogSets(cates []types.Catelog) (map[int]struct{}, map[string]struct{}) {
	byId := make(map[int]types.Catelog, len(cates))
	for _, c := range cates {
		byId[c.Id] = c
	}
	hideIds := make(map[int]struct{})
	hideNames := make(map[string]struct{})

	isHidden := func(c types.Catelog) bool {
		visited := map[int]bool{}
		curr := c
		for {
			if curr.Hide {
				return true
			}
			if curr.ParentId == nil || *curr.ParentId <= 0 || visited[curr.Id] {
				return false
			}
			visited[curr.Id] = true
			parent, ok := byId[*curr.ParentId]
			if !ok {
				return false
			}
			curr = parent
		}
	}

	for _, c := range cates {
		if isHidden(c) {
			hideIds[c.Id] = struct{}{}
			hideNames[c.Name] = struct{}{}
		}
	}
	return hideIds, hideNames
}

func FilterHideTools(tools []types.Tool, cates []types.Catelog) []types.Tool {
	result := make([]types.Tool, 0, len(tools))
	hideIds, hideNames := hiddenCatelogSets(cates)
	known := make(map[int]bool, len(cates))
	for _, c := range cates {
		known[c.Id] = true
	}
	for _, tool := range tools {
		_, hiddenByName := hideNames[tool.Catelog]
		hiddenById := false
		if tool.CatelogId != nil && known[*tool.CatelogId] {
			hiddenByName = false
			_, hiddenById = hideIds[*tool.CatelogId]
		}
		if !tool.Hide && !hiddenByName && !hiddenById {
			result = append(result, tool)
		}
	}
	return result
}

// FilterPublicNavigation keeps the paths to visible bookmarks, in the original
// category order. A parent may have no bookmarks of its own (#130).
func FilterPublicNavigation(tools []types.Tool, cates []types.Catelog) ([]types.Tool, []types.Catelog) {
	visible := FilterHideTools(tools, cates)
	byID := make(map[int]types.Catelog, len(cates))
	byName := make(map[string]int, len(cates))
	for _, c := range cates {
		byID[c.Id] = c
		// Legacy bookmarks use the first matching name in sort/id order, like buildCatelogTree.
		if _, ok := byName[c.Name]; !ok {
			byName[c.Name] = c.Id
		}
	}

	used := make(map[int]bool, len(cates))
	for _, tool := range visible {
		id := byName[tool.Catelog]
		if tool.CatelogId != nil {
			if _, ok := byID[*tool.CatelogId]; ok {
				id = *tool.CatelogId
			}
		}
		// Stop at a shared ancestor or a cycle in legacy data.
		for id > 0 && !used[id] {
			c, ok := byID[id]
			if !ok {
				break
			}
			used[id] = true
			if c.ParentId == nil {
				break
			}
			id = *c.ParentId
		}
	}
	result := make([]types.Catelog, 0, len(cates))
	for _, cate := range cates {
		if used[cate.Id] {
			result = append(result, cate)
		}
	}
	return visible, result
}
