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

func setNoCacheHeaders(c *gin.Context) {
	c.Header("Cache-Control", "no-cache, no-store, must-revalidate")
	c.Header("Pragma", "no-cache")
	c.Header("Expires", "0")
}

func Serve(urlPrefix string, fs ServeFileSystem) gin.HandlerFunc {
	fileserver := http.FileServer(fs)
	if urlPrefix != "" {
		fileserver = http.StripPrefix(urlPrefix, fileserver)
	}
	return func(c *gin.Context) {
		reqPath := c.Request.URL.Path

		// Never shadow backend API, MCP, shortlink, or healthcheck routes
		isBackendRoute := reqPath == "/healthz" ||
			reqPath == "/api" || strings.HasPrefix(reqPath, "/api/") ||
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
			switch {
			case reqPath == "/" || reqPath == "/index.html" || reqPath == "/service-worker.js" || reqPath == "/sw.js":
				setNoCacheHeaders(c)
			case strings.HasPrefix(reqPath, "/assets/"):
				c.Header("Cache-Control", "public, max-age=31536000, immutable")
			}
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
		setNoCacheHeaders(c)
		http.ServeContent(c.Writer, c.Request, "index.html", time.Now(), file)
		c.Abort()
	}
}
