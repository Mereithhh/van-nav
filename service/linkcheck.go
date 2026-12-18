package service

import (
	"crypto/tls"
	"errors"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
	"golang.org/x/net/publicsuffix"
)

// Accept bare domains and protocol-relative URLs without turning relative paths,
// credentials or non-web schemes into new HTTP targets.
func linkProbeURL(raw string) string {
	raw = strings.TrimSpace(raw)
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		return raw
	}
	u, err := url.Parse("https://" + strings.TrimPrefix(raw, "//"))
	if err != nil || u.User != nil || strings.HasSuffix(u.Host, ":") ||
		strings.HasPrefix(u.Hostname(), ".") || !strings.Contains(u.Hostname(), ".") {
		return ""
	}
	return u.String()
}

var errTooManyRedirects = errors.New("超过重定向次数限制")
var errBlockedRedirect = errors.New("无法检测此跳转地址")

func probeLink(t types.Tool, transport http.RoundTripper, timeout time.Duration) types.LinkCheckResult {
	res := types.LinkCheckResult{Id: t.Id, Name: t.Name, Url: t.Url, Catelog: t.Catelog}
	if utils.IsBlockedSSRFTarget(t.Url) {
		res.Unverified = true
		res.Error = "无法检测此地址"
		return res
	}
	// Some sites set a cookie before redirecting. Never share it across checks.
	jar, _ := cookiejar.New(&cookiejar.Options{PublicSuffixList: publicsuffix.List})
	client := &http.Client{
		Transport: transport,
		Timeout:   timeout,
		Jar:       jar,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			// Don't expose credentials, path or query parameters from Location.
			res.RedirectHost = req.URL.Host
			prev := via[len(via)-1].URL
			if prev.Scheme != req.URL.Scheme || !strings.EqualFold(prev.Host, req.URL.Host) {
				req.Header.Del("Referer")
			}
			if len(via) >= 10 {
				return errTooManyRedirects
			}
			if utils.IsBlockedSSRFTarget(req.URL.String()) {
				return errBlockedRedirect
			}
			return nil
		},
	}
	req, err := http.NewRequest(http.MethodGet, t.Url, nil)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

	resp, err := client.Do(req)
	if err != nil {
		// A network failure after a redirect doesn't prove the link is dead.
		res.Unverified = res.RedirectHost != "" || errors.Is(err, errBlockedRedirect)
		// Never echo the raw client error. Even a malformed Location header
		// can include a private query string.
		var dnsErr *net.DNSError
		var netErr net.Error
		switch {
		case errors.Is(err, errTooManyRedirects):
			res.Unverified = false
			res.Error = errTooManyRedirects.Error()
		case errors.Is(err, errBlockedRedirect):
			res.Error = errBlockedRedirect.Error()
		case errors.As(err, &netErr) && netErr.Timeout():
			// The first host can also time out before returning its redirect.
			res.Unverified = true
			res.Error = "连接超时"
		case errors.As(err, &dnsErr):
			res.Error = "域名解析失败"
		default:
			res.Error = "未收到有效的 HTTP 响应"
		}
		return res
	}
	defer resp.Body.Close()
	res.StatusCode = resp.StatusCode
	// Preserve reachability semantics for protected sites (401, 403, 405).
	res.Alive = resp.StatusCode != http.StatusNotFound && resp.StatusCode < 500
	if !res.Alive {
		res.Error = resp.Status
	}
	return res
}

// CheckToolLinks concurrently probes tools and reports dead vs alive status (#44, #68 & MCP check_dead_links).
func CheckToolLinks(catelog string, toolIds []int, timeoutSec int) []types.LinkCheckResult {
	if timeoutSec <= 0 {
		timeoutSec = 12
	}
	if timeoutSec > 60 {
		timeoutSec = 60
	}
	all := GetAllTool()
	idFilter := make(map[int]struct{}, len(toolIds))
	for _, id := range toolIds {
		idFilter[id] = struct{}{}
	}

	targets := make([]types.Tool, 0, len(all))
	for _, t := range all {
		if catelog != "" && t.Catelog != catelog {
			continue
		}
		if len(idFilter) > 0 {
			if _, ok := idFilter[t.Id]; !ok {
				continue
			}
		}
		probeURL := strings.TrimSpace(t.Url)
		if probeURL == "" {
			probeURL = strings.TrimSpace(t.InternalUrl)
		}
		t.Url = linkProbeURL(probeURL)
		if t.Url == "" {
			continue
		}
		targets = append(targets, t)
	}

	timeout := time.Duration(timeoutSec) * time.Second
	// A transport dials independently of the request deadline. Give the dialer
	// its own budget so it can split time across the host's resolved addresses.
	dialer := &net.Dialer{Timeout: timeout}
	transport := &http.Transport{
		DialContext:       dialer.DialContext,
		TLSClientConfig:   &tls.Config{InsecureSkipVerify: true},
		ForceAttemptHTTP2: true,
	}
	defer transport.CloseIdleConnections()

	results := make([]types.LinkCheckResult, len(targets))
	sem := make(chan struct{}, 16)
	var wg sync.WaitGroup

	for idx, tool := range targets {
		wg.Add(1)
		go func(i int, t types.Tool) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			start := time.Now()
			res := probeLink(t, transport, timeout)
			res.LatencyMs = time.Since(start).Milliseconds()
			results[i] = res
		}(idx, tool)
	}
	wg.Wait()
	return results
}

// SummarizeLinkChecks keeps REST and MCP in sync. Unverified destinations
// must never be included in a list of dead links for bulk removal.
func SummarizeLinkChecks(results []types.LinkCheckResult, onlyDead bool) types.LinkCheckSummary {
	summary := types.LinkCheckSummary{Total: len(results), Results: results}
	if onlyDead {
		summary.Results = make([]types.LinkCheckResult, 0)
	}
	for _, r := range results {
		switch {
		case r.Unverified:
			summary.Unverified++
		case r.Alive:
			summary.Alive++
		default:
			summary.Dead++
			if onlyDead {
				summary.Results = append(summary.Results, r)
			}
		}
	}
	return summary
}
