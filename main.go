package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path"
	"strings"
	"syscall"
	"time"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/handler"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/mcp"
	"github.com/mereith/nav/middleware"
	"github.com/mereith/nav/service"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
)

const INDEX = "index.html"

//go:embed public
var fs embed.FS

type binaryFileSystem struct {
	fs   http.FileSystem
	root string
}

func (b *binaryFileSystem) Open(name string) (http.File, error) {
	openPath := path.Join(b.root, name)
	return b.fs.Open(openPath)
}

func (b *binaryFileSystem) Exists(prefix string, filepath string) bool {
	if p := strings.TrimPrefix(filepath, prefix); len(p) < len(filepath) {
		var name string
		if p == "" {
			name = path.Join(b.root, p, INDEX)
		} else {
			name = path.Join(b.root, p)
		}
		if _, err := b.fs.Open(name); err != nil {
			return false
		}
		return true
	}
	return false
}

func BinaryFileSystem(data embed.FS, root string) *binaryFileSystem {
	return &binaryFileSystem{
		fs:   http.FS(data),
		root: root,
	}
}

func SetupRouter() *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	router := gin.Default()
	router.Use(middleware.CORSMiddleware())
	router.Use(gzip.Gzip(
		gzip.DefaultCompression,
		gzip.WithExcludedExtensions([]string{".png", ".jpg", ".jpeg", ".ico", ".svg", ".webp"}),
		gzip.WithExcludedPaths([]string{"/mcp"}),
	))
	router.GET("/healthz", handler.HealthzHandler)
	router.GET("/manifest.json", handler.ManifastHanlder)
	router.GET("/s/:slug", handler.ShortlinkRedirectHandler)
	router.Use(Serve("/", BinaryFileSystem(fs, "public")))

	// Built-in MCP Server (Streamable HTTP, protected by API Token or JWT)
	mcpGroup := router.Group("/mcp")
	mcpGroup.Use(middleware.JWTMiddleware())
	{
		mcpGroup.POST("", mcp.GinHandler)
		mcpGroup.GET("", mcp.GinHandler)
		mcpGroup.DELETE("", mcp.GinHandler)
	}

	api := router.Group("/api")
	{
		api.GET("/", handler.GetAllHandler)
		api.GET("/version", handler.Version)
		api.POST("/login", handler.LoginHandler)
		api.GET("/logout", handler.LogoutHandler)
		api.GET("/img", handler.GetLogoImgHandler)
		api.GET("/searchEngines", handler.GetEnabledSearchEnginesHandler)
		api.GET("/embed-check", handler.EmbedCheckHandler)

		admin := api.Group("/admin")
		admin.Use(middleware.JWTMiddleware())
		{
			admin.GET("/updates", handler.Updates)
			admin.POST("/updates", handler.DeployUpdate)
			admin.POST("/apiToken", handler.AddApiTokenHandler)
			admin.DELETE("/apiToken/:id", handler.DeleteApiTokenHandler)
			admin.GET("/all", handler.GetAdminAllDataHandler)
			admin.GET("/exportTools", handler.ExportToolsHandler)
			admin.POST("/importTools", handler.ImportToolsHandler)
			admin.PUT("/user", handler.UpdateUserHandler)
			admin.PUT("/setting", handler.UpdateSettingHandler)
			admin.PUT("/siteConfig", handler.UpdateSiteConfigHandler)
			admin.POST("/tool", handler.AddToolHandler)
			admin.DELETE("/tool/:id", handler.DeleteToolHandler)
			admin.PUT("/tool/:id", handler.UpdateToolHandler)
			admin.PUT("/tools/sort", handler.UpdateToolsSortHandler)
			admin.POST("/catelog", handler.AddCatelogHandler)
			admin.DELETE("/catelog/:id", handler.DeleteCatelogHandler)
			admin.PUT("/catelog/:id", handler.UpdateCatelogHandler)
			admin.POST("/checkLinks", handler.CheckLinksHandler)
			admin.POST("/refreshLogos", handler.RefreshLogosHandler)
			admin.GET("/searchEngine", handler.GetAllSearchEnginesHandler)
			admin.POST("/searchEngine", handler.AddSearchEngineHandler)
			admin.PUT("/searchEngine/:id", handler.UpdateSearchEngineHandler)
			admin.DELETE("/searchEngine/:id", handler.DeleteSearchEngineHandler)
			admin.PUT("/searchEngines/sort", handler.UpdateSearchEngineSortHandler)

			// v3.0: Bookmark HTML Import/Export (#25)
			admin.POST("/bookmarks/import-html", handler.ImportBookmarksHTMLHandler)
			admin.GET("/bookmarks/export-html", handler.ExportBookmarksHTMLHandler)

			// v3.0: Two-Way Incremental Bookmark Sync Protocol
			admin.GET("/sync/state", handler.GetSyncStateHandler)
			admin.GET("/sync/pull", handler.PullSyncHandler)
			admin.POST("/sync/push", handler.PushSyncHandler)

			// v3.3: Full Site Backup & Restore
			admin.GET("/backup", handler.ExportBackupHandler)
			admin.POST("/restore", handler.RestoreBackupHandler)
		}
	}
	return router
}

var (
	port      = flag.String("port", firstNonEmpty(os.Getenv("PORT"), "6412"), "指定监听端口")
	addr      = flag.String("addr", "0.0.0.0", "指定监听地址")
	dbPath    = flag.String("db", "./data/nav.db", "指定 SQLite 数据库路径")
	dbDriver  = flag.String("db-driver", "", "指定数据库驱动: sqlite (默认) 或 mysql/mariadb (也可通过 VAN_NAV_DB_DRIVER 设置)")
	dbDSN     = flag.String("db-dsn", "", "指定数据库连接串 DSN (mysql 必填，也可通过 VAN_NAV_DB_DSN 设置)")
	adminPath = flag.String("admin-path", "", "覆盖管理后台路径，例如 /manage-x9k2 (也可通过 VAN_NAV_ADMIN_PATH 设置)")
	mcpStdio  = flag.Bool("mcp-stdio", false, "以 MCP stdio 模式运行（供本地 AI Agent 直连）")
)

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func main() {
	flag.Parse()

	cfg := database.Config{
		Driver:               firstNonEmpty(*dbDriver, os.Getenv("VAN_NAV_DB_DRIVER")),
		DSN:                  firstNonEmpty(*dbDSN, os.Getenv("VAN_NAV_DB_DSN")),
		Cloud:                os.Getenv("VAN_NAV_CLOUD"),
		InitialAdminPassword: os.Getenv("VAN_NAV_ADMIN_PASSWORD"),
	}
	if cfg.Cloud == "" && os.Getenv("VERCEL") == "1" {
		cfg.Cloud = "vercel"
	}
	if cfg.Driver == "" && (cfg.Cloud == "vercel" || cfg.Cloud == "cloudflare") {
		cfg.Driver = "mysql"
	}
	if drv, err := database.NormalizeDriver(cfg.Driver); err == nil && drv == database.DriverSQLite && cfg.DSN == "" {
		cfg.DSN = *dbPath
	}
	if ap := firstNonEmpty(*adminPath, os.Getenv("VAN_NAV_ADMIN_PATH")); ap != "" {
		service.SetAdminPathOverride(ap)
	}

	if err := database.InitDBWithConfig(cfg); err != nil {
		logger.LogError("数据库初始化失败: %v", err)
		os.Exit(1)
	}

	if *mcpStdio {
		if err := mcp.RunStdio(); err != nil {
			fmt.Fprintf(os.Stderr, "mcp stdio error: %v\n", err)
			os.Exit(1)
		}
		return
	}

	router := SetupRouter()
	listen := fmt.Sprintf("%s:%s", *addr, *port)
	logger.LogInfo("应用启动成功，网址: http://localhost:%s (Admin: %s | MCP: http://localhost:%s/mcp | DB: %s)", *port, service.EffectiveAdminPath(), *port, database.CurrentDriver())
	srv := &http.Server{
		Addr:              listen,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.LogError("应用启动失败，错误: %s", err)
			stop()
		}
	}()

	<-ctx.Done()
	logger.LogInfo("收到停止信号，正在优雅关闭服务…")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.LogError("HTTP 服务关闭异常: %v", err)
	}
	service.WaitPendingIconTasks()
	if database.DB != nil {
		_ = database.DB.Close()
	}
	logger.LogInfo("服务已安全退出")
}
