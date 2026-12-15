package utils

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

var (
	jwtSecretMu sync.RWMutex
	jwtSecret   = []byte(RandomJWTKey())

	apiTokenCheckerMu sync.RWMutex
	apiTokenChecker   func(string) bool
)

func RandomJWTKey() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		logger.LogError("生成随机密钥失败: %v", err)
		return "fallback_secret_key_12345"
	}
	return hex.EncodeToString(b)
}

func SetJWTSecret(secret string) {
	if secret == "" {
		return
	}
	jwtSecretMu.Lock()
	jwtSecret = []byte(secret)
	jwtSecretMu.Unlock()
}

func getJWTSecret() []byte {
	jwtSecretMu.RLock()
	defer jwtSecretMu.RUnlock()
	out := make([]byte, len(jwtSecret))
	copy(out, jwtSecret)
	return out
}

func SetApiTokenChecker(fn func(string) bool) {
	apiTokenCheckerMu.Lock()
	apiTokenChecker = fn
	apiTokenCheckerMu.Unlock()
}

func HasValidApiToken(token string) bool {
	if token == "" {
		return false
	}
	apiTokenCheckerMu.RLock()
	fn := apiTokenChecker
	apiTokenCheckerMu.RUnlock()
	if fn == nil {
		return false
	}
	return fn(token)
}

// ExtractToken extracts JWT/API token from Authorization header (with or without Bearer prefix) or ?token= query param.
func ExtractToken(c *gin.Context) string {
	raw := strings.TrimSpace(c.Request.Header.Get("Authorization"))
	if raw == "" {
		raw = strings.TrimSpace(c.Query("token"))
	}
	if len(raw) > 7 && strings.EqualFold(raw[:7], "Bearer ") {
		return strings.TrimSpace(raw[7:])
	}
	return raw
}

func SignJWT(user types.User) (string, error) {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"session": "admin",
		"name":    user.Name,
		"id":      user.Id,
		"exp":     time.Now().Add(time.Hour * 24 * 30).Unix(),
	})
	return token.SignedString(getJWTSecret())
}

func SignJWTForAPI(tokenName string, tokenId int) (string, error) {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"name": tokenName,
		"id":   tokenId,
		"exp":  time.Now().Add(time.Hour * 24 * 365 * 100).Unix(),
	})
	return token.SignedString(getJWTSecret())
}

func ParseJWT(tokenString string) (*jwt.Token, error) {
	return jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return getJWTSecret(), nil
	})
}

// IsLogin checks whether request holds a valid user JWT or active API Token.
func IsLogin(c *gin.Context) bool {
	rawToken := ExtractToken(c)
	if rawToken == "" {
		return false
	}
	if HasValidApiToken(rawToken) {
		return true
	}
	token, err := ParseJWT(rawToken)
	return err == nil && token.Valid
}
