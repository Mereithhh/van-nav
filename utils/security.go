package utils

import (
	"crypto/subtle"
	"net"
	"net/url"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

// HashPassword hashes a plaintext password using bcrypt.
func HashPassword(plain string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(plain), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// IsBcryptHash reports whether a stored password already looks like a bcrypt hash.
func IsBcryptHash(stored string) bool {
	return strings.HasPrefix(stored, "$2a$") ||
		strings.HasPrefix(stored, "$2b$") ||
		strings.HasPrefix(stored, "$2y$")
}

// VerifyPassword compares a stored credential (bcrypt hash or legacy plaintext) against input.
// When matched against legacy plaintext, needsUpgrade is returned as true so the caller can
// transparently re-hash it into bcrypt.
func VerifyPassword(stored, plain string) (ok bool, needsUpgrade bool) {
	if stored == "" || plain == "" {
		return false, false
	}
	if IsBcryptHash(stored) {
		return bcrypt.CompareHashAndPassword([]byte(stored), []byte(plain)) == nil, false
	}
	if subtle.ConstantTimeCompare([]byte(stored), []byte(plain)) == 1 {
		return true, true
	}
	return false, false
}

// IsBlockedSSRFTarget rejects non-HTTP(S) URLs and cloud/link-local metadata targets
// (AWS/GCP/Azure/Alibaba Cloud IMDS) while still allowing normal self-hosted LAN addresses.
func IsBlockedSSRFTarget(rawURL string) bool {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return true
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return true
	}
	host := strings.ToLower(strings.TrimSpace(parsed.Hostname()))
	if host == "" {
		return true
	}

	// Block well-known cloud metadata hostnames
	blockedHosts := []string{
		"metadata.google.internal",
		"metadata.goog",
		"metadata.azure.com",
		"instance-data",
	}
	for _, bh := range blockedHosts {
		if host == bh || strings.HasSuffix(host, "."+bh) {
			return true
		}
	}

	// Block cloud metadata & link-local IP literals (e.g. 169.254.169.254, 100.100.100.200, fd00:ec2::254)
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast() {
			return true
		}
		if ip.String() == "100.100.100.200" || ip.String() == "fd00:ec2::254" {
			return true
		}
	}
	return false
}

// LoginRateLimiter provides a lightweight per-IP sliding window failed-login throttle.
type LoginRateLimiter struct {
	mu          sync.Mutex
	maxAttempts int
	window      time.Duration
	attempts    map[string][]time.Time
}

func NewLoginRateLimiter(maxAttempts int, window time.Duration) *LoginRateLimiter {
	return &LoginRateLimiter{
		maxAttempts: maxAttempts,
		window:      window,
		attempts:    make(map[string][]time.Time),
	}
}

var DefaultLoginLimiter = NewLoginRateLimiter(10, 5*time.Minute)

func (l *LoginRateLimiter) pruneLocked(ip string, now time.Time) []time.Time {
	cutoff := now.Add(-l.window)
	list := l.attempts[ip]
	kept := list[:0]
	for _, ts := range list {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) == 0 {
		delete(l.attempts, ip)
		return nil
	}
	l.attempts[ip] = kept
	return kept
}

// Allow checks whether an IP is currently permitted to attempt login.
func (l *LoginRateLimiter) Allow(ip string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	kept := l.pruneLocked(ip, now)
	if len(kept) >= l.maxAttempts {
		retryAfter := l.window - now.Sub(kept[0])
		if retryAfter < time.Second {
			retryAfter = time.Second
		}
		return false, retryAfter
	}
	return true, 0
}

func (l *LoginRateLimiter) RecordFailure(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	kept := l.pruneLocked(ip, now)
	l.attempts[ip] = append(kept, now)
}

func (l *LoginRateLimiter) RecordSuccess(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.attempts, ip)
}

func (l *LoginRateLimiter) Reset() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.attempts = make(map[string][]time.Time)
}
