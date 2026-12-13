package service

import (
	"database/sql"
	"net/url"
	"strings"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/goscraper"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

// Limit concurrent outbound icon fetches so bulk imports never exhaust sockets
var iconFetchSem = make(chan struct{}, 4)

func resolveIconURL(pageLink, icon string) string {
	icon = strings.TrimSpace(icon)
	if icon == "" {
		return ""
	}
	if strings.HasPrefix(icon, "http://") || strings.HasPrefix(icon, "https://") || strings.HasPrefix(icon, "data:") {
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

func getIcon(targetURL string) string {
	logger.LogInfo("getIcon: %s", targetURL)
	s, err := goscraper.Scrape(targetURL, 3)
	if err == nil && s != nil && s.Preview.Icon != "" {
		if resolved := resolveIconURL(s.Preview.Link, s.Preview.Icon); resolved != "" {
			logger.LogInfo("getIcon scraped: %s", resolved)
			return resolved
		}
	}

	// Fallback to /favicon.ico on target host or configured faviconFallback template (#122)
	parsed, err := url.Parse(targetURL)
	if err != nil || parsed.Host == "" {
		return ""
	}
	setting := GetSetting()
	if strings.Contains(setting.FaviconFallback, "{host}") {
		return strings.ReplaceAll(setting.FaviconFallback, "{host}", parsed.Host)
	}
	return parsed.Scheme + "://" + parsed.Host + "/favicon.ico"
}

func LazyFetchLogo(targetURL string, id int64) {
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
	go func() {
		iconFetchSem <- struct{}{}
		defer func() { <-iconFetchSem }()
		UpdateImg(rawURL)
	}()
}

// GetImgFromDB looks up cached base64 image by raw URL. Returns (img, found).
func GetImgFromDB(rawURL string) (types.Img, bool) {
	var result types.Img
	urlEncoded := url.QueryEscape(rawURL)
	err := database.DB.QueryRow(`SELECT id, url, value FROM nav_img WHERE url = ? LIMIT 1`, urlEncoded).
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
	_, _ = database.DB.Exec(`DELETE FROM nav_img WHERE url = ?`, urlEncoded)
}

func UpdateImg(rawURL string) {
	if rawURL == "" || (!strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://")) {
		return
	}
	urlEncoded := url.QueryEscape(rawURL)
	var exists int
	if err := database.DB.QueryRow(`SELECT 1 FROM nav_img WHERE url = ? LIMIT 1`, urlEncoded).Scan(&exists); err == nil && exists == 1 {
		return
	}

	base64ImgValue := utils.GetImgBase64FromUrl(rawURL)
	if base64ImgValue == "" {
		return
	}
	if _, err := database.DB.Exec(`INSERT INTO nav_img (url, value) VALUES (?, ?)`, urlEncoded, base64ImgValue); err != nil {
		logger.LogError("写入 nav_img 失败 (%s): %v", rawURL, err)
	}
}
