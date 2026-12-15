// Package release shares the shipped version across the web, API and MCP.
package release

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed VERSION
var version string
var Current = strings.TrimSpace(version)

const Endpoint = "https://api.github.com/repos/Mereithhh/van-nav/releases/latest"

var stable = regexp.MustCompile("^v?(0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})$")

func Newer(candidate, current string) bool {
	a, b := stable.FindStringSubmatch(candidate), stable.FindStringSubmatch(current)
	if a == nil || b == nil {
		return false
	}
	for i := 1; i <= 3; i++ {
		x, _ := strconv.Atoi(a[i])
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y
		}
	}
	return false
}

type Checker struct {
	mu       sync.Mutex
	endpoint string
	latest   string
	checked  time.Time
	err      error
}

func NewChecker(endpoint string) *Checker { return &Checker{endpoint: endpoint} }

// Cache successes for six hours, errors for a minute. Manual checks can
// bypass the long cache but cannot consume the full GitHub API quota at once.
func (c *Checker) Latest(manual bool) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	ttl := 6 * time.Hour
	if manual || c.err != nil {
		ttl = time.Minute
	}
	if time.Since(c.checked) >= ttl {
		c.latest, c.err = fetch(c.endpoint)
		c.checked = time.Now()
	}
	return c.latest, c.err
}

func fetch(endpoint string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "Van-Nav")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var v struct {
		Tag        string `json:"tag_name"`
		Draft      bool
		Prerelease bool
	}
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v) != nil || v.Draft || v.Prerelease || !stable.MatchString(v.Tag) {
		return "", errors.New("stable release unavailable")
	}
	return strings.TrimPrefix(v.Tag, "v"), nil
}
