package handler

import (
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

func ExportToolsHandler(c *gin.Context) {
	tools := service.GetAllTool()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "导出工具成功",
		"data":    tools,
	})
}

func ImportToolsHandler(c *gin.Context) {
	var tools []types.Tool
	if err := c.ShouldBindJSON(&tools); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if err := service.ImportTools(tools); err != nil {
		logger.LogError("导入工具失败: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "导入工具成功",
	})
}

func DeleteApiTokenHandler(c *gin.Context) {
	id := c.Param("id")
	if err := service.DeleteApiToken(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "删除 API Token 成功",
	})
}

func AddApiTokenHandler(c *gin.Context) {
	var token types.AddTokenDto
	if err := c.ShouldBindJSON(&token); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	newId := utils.GenerateId()
	signedJwt, err := utils.SignJWTForAPI(token.Name, newId)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if err := service.AddApiTokenInDB(types.Token{
		Name:     token.Name,
		Value:    signedJwt,
		Id:       newId,
		Disabled: 0,
	}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"id":    newId,
			"Value": signedJwt,
			"Name":  token.Name,
		},
		"message": "添加 Token 成功",
	})
}

func UpdateSettingHandler(c *gin.Context) {
	var data types.Setting
	if err := c.ShouldBindJSON(&data); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	logger.LogInfo("更新配置: title=%s hideAdmin=%v hideGithub=%v privateMode=%v", data.Title, data.HideAdmin, data.HideGithub, data.PrivateMode)
	if err := service.UpdateSetting(data); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "更新配置成功",
	})
}

func UpdateUserHandler(c *gin.Context) {
	var data types.UpdateUserDto
	if err := c.ShouldBindJSON(&data); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if err := service.UpdateUser(data); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "更新用户成功",
	})
}

func GetAllHandler(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	revision := service.CurrentSyncRevision()
	setting := service.GetSetting()
	isLogin := utils.IsLogin(c)

	// Do not leak customized admin path to unauthenticated visitors (#71)
	publicSetting := setting
	if !isLogin && publicSetting.AdminPath != "/admin" {
		publicSetting.AdminPath = ""
	}

	// Private mode (#77): unauthenticated visitors only get setting + authRequired flag
	if setting.PrivateMode && !isLogin {
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"data": gin.H{
				"tools":        []types.Tool{},
				"catelogs":     []types.Catelog{},
				"tags":         []string{},
				"setting":      publicSetting,
				"isLogin":      false,
				"authRequired": true,
			},
		})
		return
	}

	tools := service.GetAllTool()
	catelogs := service.GetAllCatelog()
	if !isLogin {
		tools = utils.FilterHideTools(tools, catelogs)
		catelogs = utils.FilterHideCates(catelogs)
	}
	siteConfig := service.GetSiteConfig()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"revision":     revision,
			"tools":        tools,
			"catelogs":     catelogs,
			"tags":         service.GetAllTags(tools),
			"setting":      publicSetting,
			"siteConfig":   siteConfig,
			"isLogin":      isLogin,
			"authRequired": false,
		},
	})
}

func GetLogoImgHandler(c *gin.Context) {
	rawURL := strings.TrimSpace(c.Query("url"))
	if rawURL == "" {
		c.Status(http.StatusNotFound)
		return
	}

	// Pass through data: URIs directly if someone hits /api/img?url=data:...
	if strings.HasPrefix(rawURL, "data:") {
		parts := strings.SplitN(rawURL, ",", 2)
		if len(parts) == 2 && strings.Contains(parts[0], ";base64") {
			mime := strings.TrimSuffix(strings.TrimPrefix(parts[0], "data:"), ";base64")
			if decoded, err := base64.StdEncoding.DecodeString(parts[1]); err == nil {
				c.Header("Cache-Control", "public, max-age=86400")
				c.Data(http.StatusOK, mime, decoded)
				return
			}
		}
		c.Status(http.StatusBadRequest)
		return
	}

	if utils.IsBlockedSSRFTarget(rawURL) {
		c.Status(http.StatusForbidden)
		return
	}

	img, found := service.GetImgFromDB(rawURL)
	if !found {
		// Only fetch uncached logos on demand if caller is authenticated or URL belongs to a stored tool
		if (strings.HasPrefix(rawURL, "http://") || strings.HasPrefix(rawURL, "https://")) &&
			(utils.IsLogin(c) || service.IsKnownToolURL(rawURL)) {
			service.UpdateImgAsync(rawURL)
		}
		c.Status(http.StatusNotFound)
		return
	}

	decoded, err := base64.StdEncoding.DecodeString(img.Value)
	if err != nil || len(decoded) == 0 {
		c.Status(http.StatusNotFound)
		return
	}

	mimeType := utils.DetectImageMIME(decoded, rawURL)
	c.Header("Cache-Control", "public, max-age=86400")
	c.Data(http.StatusOK, mimeType, decoded)
}

func GetAdminAllDataHandler(c *gin.Context) {
	tools := service.GetAllTool()
	catelogs := service.GetAllCatelog()
	setting := service.GetSetting()
	siteConfig := service.GetSiteConfig()
	tokens := service.GetApiTokens()
	username, _ := c.Get("username")
	uid, _ := c.Get("uid")
	primaryUser := service.GetFirstUser()
	if username == "apiToken" || username == nil || uid == float64(primaryUser.Id) || uid == primaryUser.Id {
		username = primaryUser.Name
		uid = primaryUser.Id
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"tools":             tools,
			"catelogs":          catelogs,
			"tags":              service.GetAllTags(tools),
			"setting":           setting,
			"siteConfig":        siteConfig,
			"syncState":         service.GetSyncState(),
			"isDefaultPassword": service.IsUsingDefaultAdminPassword(primaryUser),
			"user": gin.H{
				"name": username,
				"id":   uid,
			},
			"tokens": tokens,
		},
	})
}

func LoginHandler(c *gin.Context) {
	clientIP := c.ClientIP()
	if ok, retryAfter := utils.DefaultLoginLimiter.Allow(clientIP); !ok {
		secs := int(retryAfter.Seconds())
		c.Header("Retry-After", strconv.Itoa(secs))
		c.JSON(http.StatusTooManyRequests, gin.H{
			"success":      false,
			"errorMessage": fmt.Sprintf("登录尝试过于频繁，请在 %d 秒后重试", secs),
		})
		return
	}

	var loginDto types.LoginDto
	if err := c.ShouldBindJSON(&loginDto); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	user := service.GetUser(loginDto.Name)
	if user.Name == "" {
		utils.DefaultLoginLimiter.RecordFailure(clientIP)
		c.JSON(http.StatusUnauthorized, gin.H{
			"success":      false,
			"errorMessage": "用户不存在",
		})
		return
	}
	matched, needsUpgrade := utils.VerifyPassword(user.Password, loginDto.Password)
	if !matched {
		utils.DefaultLoginLimiter.RecordFailure(clientIP)
		c.JSON(http.StatusUnauthorized, gin.H{
			"success":      false,
			"errorMessage": "密码错误",
		})
		return
	}
	utils.DefaultLoginLimiter.RecordSuccess(clientIP)
	if needsUpgrade {
		service.UpgradeUserPasswordHash(user.Id, loginDto.Password)
	}
	token, err := utils.SignJWT(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "登录成功",
		"data": gin.H{
			"user": gin.H{
				"name": user.Name,
				"id":   user.Id,
			},
			"token":     token,
			"adminPath": service.EffectiveAdminPath(),
		},
	})
}

func LogoutHandler(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "登出成功",
	})
}

func AddToolHandler(c *gin.Context) {
	var tool types.AddToolDto
	if err := c.ShouldBindJSON(&tool); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	id, err := service.AddTool(tool)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if tool.Logo == "" {
		target := tool.Url
		if target == "" {
			target = tool.InternalUrl
		}
		if target != "" {
			service.LazyFetchLogoAsync(target, id)
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"id": id,
		},
		"message": "添加成功",
	})
}

func DeleteToolHandler(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": "无效的工具 ID",
		})
		return
	}
	if err := service.DeleteTool(id); err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, sql.ErrNoRows) {
			status = http.StatusNotFound
		}
		c.JSON(status, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "删除成功",
	})
}

func UpdateToolHandler(c *gin.Context) {
	var tool types.UpdateToolDto
	if err := c.ShouldBindJSON(&tool); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if paramId, err := strconv.Atoi(c.Param("id")); err == nil && paramId > 0 {
		tool.Id = paramId
	}
	if err := service.UpdateTool(tool); err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, sql.ErrNoRows) {
			status = http.StatusNotFound
		}
		c.JSON(status, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if tool.Logo == "" {
		target := tool.Url
		if target == "" {
			target = tool.InternalUrl
		}
		if target != "" {
			service.LazyFetchLogoAsync(target, int64(tool.Id))
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "更新成功",
	})
}

func AddCatelogHandler(c *gin.Context) {
	var catelog types.AddCatelogDto
	if err := c.ShouldBindJSON(&catelog); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	id, err := service.AddCatelog(catelog)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    gin.H{"id": id},
		"message": "增加分类成功",
	})
}

func DeleteCatelogHandler(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": "无效的分类 ID",
		})
		return
	}
	if err := service.DeleteCatelog(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "删除分类成功",
	})
}

func UpdateCatelogHandler(c *gin.Context) {
	var catelog types.UpdateCatelogDto
	if err := c.ShouldBindJSON(&catelog); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if paramId, err := strconv.Atoi(c.Param("id")); err == nil && paramId > 0 {
		catelog.Id = paramId
	}
	if err := service.UpdateCatelog(catelog); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "更新分类成功",
	})
}

func CheckLinksHandler(c *gin.Context) {
	var req types.CheckLinksRequestDto
	_ = c.ShouldBindJSON(&req)
	results := service.CheckToolLinks(req.Catelog, req.ToolIds, req.TimeoutSeconds)
	aliveCount, deadCount := 0, 0
	for _, r := range results {
		if r.Alive {
			aliveCount++
		} else {
			deadCount++
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"total":   len(results),
			"alive":   aliveCount,
			"dead":    deadCount,
			"results": results,
		},
	})
}

func ManifastHanlder(c *gin.Context) {
	setting := service.GetSetting()
	title := setting.Title
	if title == "" {
		title = "Van Nav"
	}
	logo192 := setting.Logo192
	if logo192 == "" {
		logo192 = "logo192.png"
	}
	logo512 := setting.Logo512
	if logo512 == "" {
		logo512 = "logo512.png"
	}
	c.JSON(http.StatusOK, gin.H{
		"short_name": title,
		"name":       title,
		"icons": []gin.H{
			{
				"src":   logo192,
				"type":  "image/png",
				"sizes": "192x192",
			},
			{
				"src":   logo512,
				"type":  "image/png",
				"sizes": "512x512",
			},
		},
		"start_url":        "/",
		"background_color": "#ffffff",
		"display":          "standalone",
		"scope":            "/",
		"theme_color":      "#000000",
	})
}

func UpdateToolsSortHandler(c *gin.Context) {
	var updates []types.UpdateToolsSortDto
	if err := c.ShouldBindJSON(&updates); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	if err := service.UpdateToolsSort(updates); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success":      false,
			"errorMessage": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "更新排序成功",
	})
}

func UpdateSiteConfigHandler(c *gin.Context) {
	var data types.SiteConfig
	if err := c.ShouldBindJSON(&data); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	if err := service.UpdateSiteConfig(data); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "更新网站配置成功"})
}

func GetAllSearchEnginesHandler(c *gin.Context) {
	engines, err := database.GetAllSearchEngines()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": engines})
}

func GetEnabledSearchEnginesHandler(c *gin.Context) {
	engines, err := database.GetEnabledSearchEngines()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": engines})
}

func AddSearchEngineHandler(c *gin.Context) {
	var engine types.SearchEngine
	if err := c.ShouldBindJSON(&engine); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	id, err := database.AddSearchEngine(engine)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "添加搜索引擎成功", "data": gin.H{"id": id}})
}

func UpdateSearchEngineHandler(c *gin.Context) {
	var engine types.SearchEngine
	if err := c.ShouldBindJSON(&engine); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": "无效的ID"})
		return
	}
	engine.Id = id
	if err := database.UpdateSearchEngine(engine); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "更新搜索引擎成功"})
}

func DeleteSearchEngineHandler(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": "无效的ID"})
		return
	}
	if err := database.DeleteSearchEngine(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "删除搜索引擎成功"})
}

func UpdateSearchEngineSortHandler(c *gin.Context) {
	var sortData []struct {
		Id   int `json:"id"`
		Sort int `json:"sort"`
	}
	if err := c.ShouldBindJSON(&sortData); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	if err := database.UpdateSearchEngineSort(sortData); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "更新排序成功"})
}

// ShortlinkRedirectHandler resolves /s/:slug to a tool's primary or internal URL (#30).
func ShortlinkRedirectHandler(c *gin.Context) {
	setting := service.GetSetting()
	if !setting.EnableShortlink {
		c.Status(http.StatusNotFound)
		return
	}
	slug := strings.TrimSpace(c.Param("slug"))
	if slug == "" {
		c.Status(http.StatusNotFound)
		return
	}
	tool, err := service.GetToolByShortCode(slug)
	if err != nil {
		c.Status(http.StatusNotFound)
		return
	}
	isLogin := utils.IsLogin(c)
	if (setting.PrivateMode || tool.Hide) && !isLogin {
		c.Status(http.StatusNotFound)
		return
	}
	target := tool.Url
	if (strings.EqualFold(c.Query("mode"), "internal") || target == "") && tool.InternalUrl != "" {
		target = tool.InternalUrl
	}
	if target == "" {
		c.Status(http.StatusNotFound)
		return
	}
	c.Redirect(http.StatusFound, target)
}

// EmbedCheckHandler checks whether a URL allows iframe embedding (#73).
func EmbedCheckHandler(c *gin.Context) {
	rawURL := strings.TrimSpace(c.Query("url"))
	if rawURL == "" {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": "缺少 url 参数"})
		return
	}
	if utils.IsBlockedSSRFTarget(rawURL) {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "errorMessage": "禁止探测受保护地址"})
		return
	}
	if !utils.IsLogin(c) && !service.IsKnownToolURL(rawURL) {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "errorMessage": "仅允许探测已收录的工具链接"})
		return
	}
	result := service.CheckEmbeddable(rawURL)
	c.JSON(http.StatusOK, gin.H{"success": true, "data": result})
}

// ImportBookmarksHTMLHandler imports Chrome/Edge/Firefox/Safari Netscape HTML bookmarks (#25).
func ImportBookmarksHTMLHandler(c *gin.Context) {
	var req types.BookmarkImportRequestDto
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	res, err := service.ImportBookmarksHTML(req)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "书签导入成功", "data": res})
}

// ExportBookmarksHTMLHandler exports all categories and tools as Netscape HTML bookmarks.
func ExportBookmarksHTMLHandler(c *gin.Context) {
	setting := service.GetSetting()
	htmlDoc := service.ExportBookmarksHTML(setting.Title + " Bookmarks")
	c.Header("Content-Disposition", `attachment; filename="van-nav-bookmarks.html"`)
	c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(htmlDoc))
}

func GetSyncStateHandler(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"success": true, "data": service.GetSyncState()})
}

func PullSyncHandler(c *gin.Context) {
	var sinceRev int64
	if raw := strings.TrimSpace(c.Query("since")); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v >= 0 {
			sinceRev = v
		}
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": service.PullSync(sinceRev)})
}

func PushSyncHandler(c *gin.Context) {
	var req types.SyncPushRequestDto
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	res, err := service.PushSync(req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": res})
}

// RefreshLogosHandler batch-fetches and caches missing or all tool icons (#68).
func RefreshLogosHandler(c *gin.Context) {
	var req types.RefreshLogosRequestDto
	_ = c.ShouldBindJSON(&req)
	res := service.RefreshToolLogos(req)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "批量抓取图标完成",
		"data":    res,
	})
}

// HealthzHandler reports live process and database readiness for Docker/Kubernetes probes.
func HealthzHandler(c *gin.Context) {
	if database.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "error", "error": "database not initialized"})
		return
	}
	if err := database.DB.Ping(); err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "error", "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"status": "ok",
		"db":     string(database.CurrentDriver()),
	})
}

// ExportBackupHandler exports a complete portable JSON snapshot of site settings, categories, tools, search engines, and icon cache.
func ExportBackupHandler(c *gin.Context) {
	includeImgs := c.DefaultQuery("includeImgs", "1") != "0"
	backup := service.ExportFullBackup(includeImgs)
	filename := fmt.Sprintf("van-nav-backup-%s.json", time.Now().Format("20060102-150405"))
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    backup,
	})
}

// RestoreBackupHandler restores a full site backup snapshot while preserving user credentials and API tokens.
func RestoreBackupHandler(c *gin.Context) {
	var backup types.SiteBackup
	if err := c.ShouldBindJSON(&backup); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	res, err := service.RestoreFullBackup(backup)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "errorMessage": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "整站数据还原成功",
		"data":    res,
	})
}
