package main

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mereith/nav/logger"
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
		if fs.Exists(urlPrefix, c.Request.URL.Path) {
			fileserver.ServeHTTP(c.Writer, c.Request)
			c.Abort()
		} else {
			path := c.Request.URL.Path
			isBackendRoute := path == "/api" || strings.HasPrefix(path, "/api/") ||
				path == "/mcp" || strings.HasPrefix(path, "/mcp/")
			if isBackendRoute {
				return
			}
			file, err := fs.Open("index.html")
			if err != nil {
				logger.LogError("文件不存在: %s", c.Request.URL.Path)
				return
			}
			defer file.Close()
			http.ServeContent(c.Writer, c.Request, "index.html", time.Now(), file)
			c.Abort()
		}
	}
}
