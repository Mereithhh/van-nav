package service

import (
	"crypto/tls"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

var embedProbeClient = &http.Client{
	Timeout: 4 * time.Second,
	Transport: &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	},
}

// CheckEmbeddable inspects X-Frame-Options and Content-Security-Policy frame-ancestors (#73)
// so the frontend can gracefully offer a direct "Open in New Tab" fallback when embedding is blocked.
func CheckEmbeddable(rawURL string) types.EmbedCheckResult {
	res := types.EmbedCheckResult{
		Url:        rawURL,
		Embeddable: true,
	}
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		res.Embeddable = false
		res.Reason = "仅支持 HTTP/HTTPS 链接内嵌预览"
		return res
	}
	if utils.IsBlockedSSRFTarget(parsed.String()) {
		res.Embeddable = false
		res.Reason = "禁止探测受保护地址"
		return res
	}

	req, err := http.NewRequest(http.MethodHead, parsed.String(), nil)
	if err != nil {
		res.Embeddable = false
		res.Reason = err.Error()
		return res
	}
	req.Header.Set("User-Agent", "VanNav-EmbedCheck/3.0")

	resp, err := embedProbeClient.Do(req)
	if err != nil || (resp != nil && (resp.StatusCode == http.StatusMethodNotAllowed || resp.StatusCode == http.StatusForbidden)) {
		if resp != nil {
			_ = resp.Body.Close()
		}
		reqGet, _ := http.NewRequest(http.MethodGet, parsed.String(), nil)
		reqGet.Header.Set("User-Agent", "VanNav-EmbedCheck/3.0")
		resp, err = embedProbeClient.Do(reqGet)
	}
	if err != nil {
		// Unreachable from server (e.g. LAN-only URL reachable by user's browser) -> optimistic true with note
		res.Embeddable = true
		res.Reason = "服务端无法直连探测，由浏览器尝试加载"
		return res
	}
	defer resp.Body.Close()

	xfo := strings.TrimSpace(resp.Header.Get("X-Frame-Options"))
	res.XFrameOptions = xfo
	if xfo != "" {
		upper := strings.ToUpper(xfo)
		if strings.Contains(upper, "DENY") || strings.Contains(upper, "SAMEORIGIN") {
			res.Embeddable = false
			res.Reason = "目标站点设置了 X-Frame-Options: " + xfo
			return res
		}
	}

	csp := resp.Header.Get("Content-Security-Policy")
	if csp != "" {
		for _, directive := range strings.Split(csp, ";") {
			d := strings.TrimSpace(directive)
			if strings.HasPrefix(strings.ToLower(d), "frame-ancestors") {
				res.FrameAncestors = d
				lower := strings.ToLower(d)
				if !strings.Contains(lower, "*") {
					res.Embeddable = false
					res.Reason = "目标站点设置了 CSP " + d
					return res
				}
			}
		}
	}
	return res
}
