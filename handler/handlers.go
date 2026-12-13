package handler

import (
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"strconv"
	"strings"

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
	setting := service.GetSetting()
	isLogin := utils.IsLogin(c)

	// Private mode (#77): unauthenticated visitors only get setting + authRequired flag
	if setting.PrivateMode && !isLogin {
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"data": gin.H{
				"tools":        []types.Tool{},
				"catelogs":     []types.Catelog{},
				"setting":      setting,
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
			"tools":        tools,
			"catelogs":     catelogs,
			"setting":      setting,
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

	img, found := service.GetImgFromDB(rawURL)
	if !found {
		// Trigger bounded async fetch for future requests and return 404 so frontend displays clean fallback (#110)
		if strings.HasPrefix(rawURL, "http://") || strings.HasPrefix(rawURL, "https://") {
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
	if username == "apiToken" || username == nil {
		u := service.GetFirstUser()
		username = u.Name
		uid = u.Id
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data": gin.H{
			"tools":      tools,
			"catelogs":   catelogs,
			"setting":    setting,
			"siteConfig": siteConfig,
			"user": gin.H{
				"name": username,
				"id":   uid,
			},
			"tokens": tokens,
		},
	})
}

func LoginHandler(c *gin.Context) {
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
		c.JSON(http.StatusUnauthorized, gin.H{
			"success":      false,
			"errorMessage": "用户不存在",
		})
		return
	}
	if user.Password != loginDto.Password {
		c.JSON(http.StatusUnauthorized, gin.H{
			"success":      false,
			"errorMessage": "密码错误",
		})
		return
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
			"token": token,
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
		go service.LazyFetchLogo(tool.Url, id)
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
		go service.LazyFetchLogo(tool.Url, int64(tool.Id))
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
