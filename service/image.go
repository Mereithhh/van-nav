package service

import (
	"crypto/tls"
	"database/sql"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	xhtml "golang.org/x/net/html"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/goscraper"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

// Limit concurrent outbound icon fetches so bulk imports never exhaust sockets
var (
	iconFetchSem = make(chan struct{}, 6)
	iconTasksWG  sync.WaitGroup
)

// WaitPendingIconTasks waits for in-flight background icon fetch goroutines to complete (used in tests/shutdown).
func WaitPendingIconTasks() {
	iconTasksWG.Wait()
}

var htmlIconClient = &http.Client{
	Timeout: 8 * time.Second,
	Transport: &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	},
}

func resolveIconURL(pageLink, icon string) string {
	icon = strings.TrimSpace(icon)
	if icon == "" {
		return ""
	}
	if strings.HasPrefix(icon, "data:") {
		return icon
	}
	if strings.HasPrefix(icon, "//") {
		if base, err := url.Parse(strings.TrimSpace(pageLink)); err == nil && base.Scheme != "" {
			return base.Scheme + ":" + icon
		}
		return "https:" + icon
	}
	if strings.HasPrefix(icon, "http://") || strings.HasPrefix(icon, "https://") {
		return icon
	}
	base, err := url.Parse(strings.TrimSpace(pageLink))
	if err != nil || base.Host == "" {
		return ""
	}
	ref, err := url.Parse(icon)
	if err != nil {
		return ""
	}
	return base.ResolveReference(ref).String()
}

// extractIconFromHTML fetches HTML with a modern browser User-Agent and inspects
// <link rel="icon" | "shortcut icon" | "apple-touch-icon" | "mask-icon"> (#68).
func extractIconFromHTML(targetURL string) string {
	req, err := http.NewRequest(http.MethodGet, targetURL, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

	resp, err := htmlIconClient.Do(req)
	if err != nil || resp == nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 400 {
		return ""
	}

	finalURL := targetURL
	if resp.Request != nil && resp.Request.URL != nil {
		finalURL = resp.Request.URL.String()
	}

	tokenizer := xhtml.NewTokenizer(io.LimitReader(resp.Body, 512*1024))
	bestHref := ""
	bestPriority := 0

	for {
		tt := tokenizer.Next()
		if tt == xhtml.ErrorToken {
			break
		}
		if tt == xhtml.EndTagToken && strings.EqualFold(tokenizer.Token().Data, "head") {
			break
		}
		if tt != xhtml.StartTagToken && tt != xhtml.SelfClosingTagToken {
			continue
		}
		tok := tokenizer.Token()
		if !strings.EqualFold(tok.Data, "link") {
			continue
		}
		var rel, href string
		for _, attr := range tok.Attr {
			switch strings.ToLower(attr.Key) {
			case "rel":
				rel = strings.ToLower(strings.TrimSpace(attr.Val))
			case "href":
				href = strings.TrimSpace(attr.Val)
			}
		}
		if href == "" || rel == "" {
			continue
		}
		priority := 0
		switch {
		case strings.Contains(rel, "apple-touch-icon"):
			priority = 3
		case rel == "icon" || rel == "shortcut icon" || strings.Contains(rel, "icon"):
			priority = 2
		}
		if priority > bestPriority {
			if resolved := resolveIconURL(finalURL, href); resolved != "" {
				bestHref = resolved
				bestPriority = priority
			}
		}
	}
	return bestHref
}

func parentDomainHost(host string) string {
	h := host
	if stripped, _, err := net.SplitHostPort(host); err == nil {
		h = stripped
	}
	if net.ParseIP(h) != nil {
		return ""
	}
	parts := strings.Split(h, ".")
	if len(parts) <= 2 {
		return ""
	}
	return strings.Join(parts[len(parts)-2:], ".")
}

func getIcon(targetURL string) string {
	targetURL = strings.TrimSpace(targetURL)
	if targetURL == "" {
		return ""
	}
	logger.LogInfo("getIcon: %s", targetURL)

	// Stage 1: direct modern-UA HTML <link rel="*icon*"> parse on exact URL
	if icon := extractIconFromHTML(targetURL); icon != "" {
		return icon
	}

	// Stage 2: legacy goscraper fallback
	if s, err := goscraper.Scrape(targetURL, 3); err == nil && s != nil && s.Preview.Icon != "" {
		if resolved := resolveIconURL(s.Preview.Link, s.Preview.Icon); resolved != "" {
			return resolved
		}
	}

	parsed, err := url.Parse(targetURL)
	if err != nil || parsed.Host == "" {
		return ""
	}
	origin := parsed.Scheme + "://" + parsed.Host

	// Stage 3: if target had a deep path (e.g. helpguide.sony.net/ilc/...), try host root HTML
	if parsed.Path != "" && parsed.Path != "/" {
		if icon := extractIconFromHTML(origin + "/"); icon != "" {
			return icon
		}
	}

	// Stage 4: verify host /favicon.ico actually returns a valid image
	hostFavicon := origin + "/favicon.ico"
	if utils.GetImgBase64FromUrl(hostFavicon) != "" {
		return hostFavicon
	}

	// Stage 5: for subdomains (e.g. v.qq.com, support.captureone.com), try root domain /favicon.ico (#68)
	if parent := parentDomainHost(parsed.Host); parent != "" {
		parentFavicon := parsed.Scheme + "://" + parent + "/favicon.ico"
		if utils.GetImgBase64FromUrl(parentFavicon) != "" {
			return parentFavicon
		}
	}

	// Stage 6: custom faviconFallback template if configured
	setting := GetSetting()
	if strings.Contains(setting.FaviconFallback, "{host}") {
		return strings.ReplaceAll(setting.FaviconFallback, "{host}", parsed.Host)
	}
	return hostFavicon
}

func LazyFetchLogoAsync(targetURL string, id int64) {
	if strings.TrimSpace(targetURL) == "" {
		return
	}
	iconTasksWG.Add(1)
	go func() {
		defer iconTasksWG.Done()
		LazyFetchLogo(targetURL, id)
	}()
}

func LazyFetchLogo(targetURL string, id int64) {
	if strings.TrimSpace(targetURL) == "" {
		return
	}
	iconFetchSem <- struct{}{}
	defer func() { <-iconFetchSem }()

	logo := getIcon(targetURL)
	if logo != "" {
		UpdateToolIcon(id, logo)
	}
}

func UpdateImgAsync(rawURL string) {
	if rawURL == "" || (!strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://")) {
		return
	}
	iconTasksWG.Add(1)
	go func() {
		defer iconTasksWG.Done()
		iconFetchSem <- struct{}{}
		defer func() { <-iconFetchSem }()
		UpdateImg(rawURL)
	}()
}

// GetImgFromDB looks up cached base64 image by raw URL. Returns (img, found).
func GetImgFromDB(rawURL string) (types.Img, bool) {
	var result types.Img
	urlEncoded := url.QueryEscape(rawURL)
	err := database.DB.QueryRow("SELECT `id`, `url`, `value` FROM `nav_img` WHERE `url` = ? LIMIT 1", urlEncoded).
		Scan(&result.Id, &result.Url, &result.Value)
	if err == nil && result.Value != "" {
		return result, true
	}
	if err != nil && err != sql.ErrNoRows {
		logger.LogError("查询 nav_img 失败: %v", err)
	}
	return result, false
}

func DeleteImgFromDB(rawURL string) {
	urlEncoded := url.QueryEscape(rawURL)
	_, _ = database.DB.Exec("DELETE FROM `nav_img` WHERE `url` = ?", urlEncoded)
}

func UpdateImg(rawURL string) bool {
	return updateImgWithForce(rawURL, false)
}

func updateImgWithForce(rawURL string, force bool) bool {
	if rawURL == "" || (!strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://")) {
		return false
	}
	urlEncoded := url.QueryEscape(rawURL)
	if !force {
		var exists int
		if err := database.DB.QueryRow("SELECT 1 FROM `nav_img` WHERE `url` = ? LIMIT 1", urlEncoded).Scan(&exists); err == nil && exists == 1 {
			return true
		}
	}

	base64ImgValue := utils.GetImgBase64FromUrl(rawURL)
	if base64ImgValue == "" {
		return false
	}
	if force {
		_, _ = database.DB.Exec("DELETE FROM `nav_img` WHERE `url` = ?", urlEncoded)
	}
	if _, err := database.DB.Exec("INSERT INTO `nav_img` (`url`, `value`) VALUES (?, ?)", urlEncoded, base64ImgValue); err != nil {
		logger.LogError("写入 nav_img 失败 (%s): %v", rawURL, err)
		return false
	}
	return true
}

// RefreshToolLogos batch-fetches and caches icons for existing tools (#68).
func RefreshToolLogos(req types.RefreshLogosRequestDto) types.RefreshLogosResult {
	all := GetAllTool()
	idFilter := make(map[int]struct{}, len(req.ToolIds))
	for _, id := range req.ToolIds {
		idFilter[id] = struct{}{}
	}

	targets := make([]types.Tool, 0, len(all))
	for _, t := range all {
		if len(idFilter) > 0 {
			if _, ok := idFilter[t.Id]; !ok {
				continue
			}
		}
		targets = append(targets, t)
	}

	res := types.RefreshLogosResult{Total: len(targets)}
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)

	for _, tool := range targets {
		// Never overwrite inline user-uploaded data: URI icons when onlyMissing is set
		if req.OnlyMissing && strings.HasPrefix(tool.Logo, "data:") {
			mu.Lock()
			res.Skipped++
			mu.Unlock()
			continue
		}
		if req.OnlyMissing && tool.Logo != "" {
			if _, cached := GetImgFromDB(tool.Logo); cached {
				mu.Lock()
				res.Skipped++
				mu.Unlock()
				continue
			}
		}

		targetURL := strings.TrimSpace(tool.Url)
		if targetURL == "" {
			targetURL = strings.TrimSpace(tool.InternalUrl)
		}
		if !strings.HasPrefix(targetURL, "http://") && !strings.HasPrefix(targetURL, "https://") {
			mu.Lock()
			res.Skipped++
			mu.Unlock()
			continue
		}

		wg.Add(1)
		go func(t types.Tool, u string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			logo := getIcon(u)
			if logo == "" {
				mu.Lock()
				res.Failed++
				mu.Unlock()
				return
			}
			ok := strings.HasPrefix(logo, "data:") || updateImgWithForce(logo, !req.OnlyMissing)
			if !ok {
				mu.Lock()
				res.Failed++
				mu.Unlock()
				return
			}
			_, _ = database.DB.Exec("UPDATE `nav_table` SET `logo` = ? WHERE `id` = ?", logo, t.Id)
			mu.Lock()
			res.Updated++
			mu.Unlock()
		}(tool, targetURL)
	}
	wg.Wait()
	return res
}
