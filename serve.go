package main

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/service"
)

type ServeFileSystem interface {
	http.FileSystem
	Exists(prefix string, path string) bool
}

func Serve(urlPrefix string, fs ServeFileSystem) gin.HandlerFunc {
	fileserver := http.FileServer(fs)
	if urlPrefix != "" {
		fileserver = http.StripPrefix(urlPrefix, fileserver)
	}
	return func(c *gin.Context) {
		reqPath := c.Request.URL.Path

		// Never shadow backend API, MCP, or shortlink routes
		isBackendRoute := reqPath == "/api" || strings.HasPrefix(reqPath, "/api/") ||
			reqPath == "/mcp" || strings.HasPrefix(reqPath, "/mcp/") ||
			reqPath == "/s" || strings.HasPrefix(reqPath, "/s/")
		if isBackendRoute {
			return
		}

		// Custom admin path gate (#71): if a non-default admin path is configured,
		// block legacy /admin* routes with 404 so default admin URL cannot be probed.
		adminPath := service.EffectiveAdminPath()
		if adminPath != "/admin" && (reqPath == "/admin" || strings.HasPrefix(reqPath, "/admin/")) {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		if fs.Exists(urlPrefix, reqPath) {
			fileserver.ServeHTTP(c.Writer, c.Request)
			c.Abort()
			return
		}

		file, err := fs.Open("index.html")
		if err != nil {
			logger.LogError("文件不存在: %s", reqPath)
			return
		}
		defer file.Close()
		http.ServeContent(c.Writer, c.Request, "index.html", time.Now(), file)
		c.Abort()
	}
}
