package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mereith/nav/internal/release"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/utils"
)

var releases = release.NewChecker(release.Endpoint)

func Version(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	data := gin.H{"version": release.Current}
	if !service.GetSetting().PrivateMode || utils.IsLogin(c) {
		data["revision"] = service.CurrentSyncRevision()
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func hookURL() string {
	raw := os.Getenv("VAN_NAV_UPDATE_HOOK")
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Fragment != "" {
		return ""
	}
	return raw
}

func Updates(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if os.Getenv("VAN_NAV_DISABLE_UPDATE_CHECK") == "1" {
		c.JSON(200, gin.H{"success": true, "data": gin.H{"disabled": true, "current": release.Current}})
		return
	}
	latest, err := releases.Latest(c.Query("manual") == "1")
	if err != nil {
		c.JSON(502, gin.H{"success": false, "errorMessage": "暂时无法从 GitHub 获取版本，请稍后重试"})
		return
	}
	c.JSON(200, gin.H{"success": true, "data": gin.H{"current": release.Current, "latest": latest, "available": release.Newer(latest, release.Current), "canDeploy": hookURL() != "" && c.GetBool("adminSession")}})
}

var deployMu sync.Mutex
var lastDeploy time.Time

// The deployment target is operator-provided. No client-supplied URL, shell
// command, credentials, or redirect may participate in the request.
func DeployUpdate(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	fail := func(status int, message string) { c.JSON(status, gin.H{"success": false, "errorMessage": message}) }
	endpoint := hookURL()
	if !c.GetBool("adminSession") || c.GetHeader("Authorization") == "" || endpoint == "" || os.Getenv("VAN_NAV_DISABLE_UPDATE_CHECK") == "1" {
		fail(403, "当前会话或部署方式不支持在线升级")
		return
	}
	if service.IsUsingDefaultAdminPassword(service.GetFirstUser()) {
		fail(403, "请先修改默认管理员密码")
		return
	}
	var input struct {
		Version string `json:"version"`
	}
	if c.ShouldBindJSON(&input) != nil || !release.Newer(input.Version, release.Current) {
		fail(400, "无效版本")
		return
	}
	latest, err := releases.Latest(true)
	if err != nil || input.Version != latest {
		fail(409, "可用版本已变化，请重新检查")
		return
	}
	deployMu.Lock()
	if time.Since(lastDeploy) < 5*time.Minute {
		deployMu.Unlock()
		fail(429, "已提交升级请求，请稍后检查")
		return
	}
	lastDeploy = time.Now()
	deployMu.Unlock()
	payload, _ := json.Marshal(gin.H{"version": latest, "tag": "v" + latest})
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		fail(500, "升级地址配置无效")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		fail(502, "无法确认部署结果，请查看部署平台")
		return
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		fail(502, "部署平台未接受请求，请检查部署配置")
		return
	}
	c.JSON(202, gin.H{"success": true, "data": gin.H{"accepted": true}})
}
