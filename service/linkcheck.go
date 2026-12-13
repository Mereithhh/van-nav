package service

import (
	"crypto/tls"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/mereith/nav/types"
)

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
		if !strings.HasPrefix(probeURL, "http://") && !strings.HasPrefix(probeURL, "https://") {
			continue
		}
		t.Url = probeURL
		targets = append(targets, t)
	}

	client := &http.Client{
		Timeout: time.Duration(timeoutSec) * time.Second,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		},
	}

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
			res := types.LinkCheckResult{
				Id:      t.Id,
				Name:    t.Name,
				Url:     t.Url,
				Catelog: t.Catelog,
			}

			req, err := http.NewRequest(http.MethodGet, t.Url, nil)
			if err != nil {
				res.Error = err.Error()
				res.LatencyMs = time.Since(start).Milliseconds()
				results[i] = res
				return
			}
			req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
			req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

			resp, err := client.Do(req)
			res.LatencyMs = time.Since(start).Milliseconds()
			if err != nil {
				res.Error = err.Error()
				results[i] = res
				return
			}
			defer resp.Body.Close()

			res.StatusCode = resp.StatusCode
			// 2xx, 3xx, 401, 403, 405 mean service is reachable; 404 and 5xx mean dead/broken
			res.Alive = resp.StatusCode > 0 && resp.StatusCode != 404 && resp.StatusCode < 500
			if !res.Alive {
				res.Error = resp.Status
			}
			results[i] = res
		}(idx, tool)
	}
	wg.Wait()
	return results
}
