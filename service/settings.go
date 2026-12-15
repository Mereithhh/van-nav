package service

import (
	"database/sql"
	"fmt"
	"regexp"
	"strings"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

var (
	adminPathOverride string
	validAdminPathRe  = regexp.MustCompile(`^/[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$`)
	reservedPaths     = map[string]bool{
		"/api":   true,
		"/mcp":   true,
		"/s":     true,
		"/login": true,
	}
)

func SetAdminPathOverride(p string) {
	adminPathOverride = strings.TrimSpace(p)
}

func NormalizeAdminPath(raw string) (string, error) {
	p := strings.TrimSpace(raw)
	if p == "" || p == "/" {
		return "/admin", nil
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	p = strings.TrimRight(p, "/")
	if reservedPaths[strings.ToLower(p)] {
		return "", fmt.Errorf("管理后台路径不能使用保留路径 %s", p)
	}
	if !validAdminPathRe.MatchString(p) {
		return "", fmt.Errorf("管理后台路径仅支持 / 后跟 2-64 位字母、数字、连字符或下划线")
	}
	return p, nil
}

func EffectiveAdminPath() string {
	if adminPathOverride != "" {
		if p, err := NormalizeAdminPath(adminPathOverride); err == nil {
			return p
		}
	}
	return GetSetting().AdminPath
}

func defaultSetting() types.Setting {
	return types.Setting{
		Id:                    1,
		Favicon:               "favicon.ico",
		Title:                 "Van Nav",
		GovRecord:             "",
		Logo192:               "logo192.png",
		Logo512:               "logo512.png",
		HideAdmin:             false,
		HideGithub:            false,
		JumpTargetBlank:       true,
		HideThemeSwitch:       false,
		DisableTimeBasedTheme: false,
		DefaultTheme:          "system",
		EnableSearchEngine:    true,
		PrivateMode:           false,
		CustomCSS:             "",
		CustomHeader:          "",
		CustomFooter:          "",
		FaviconFallback:       "letter",
		AdminPath:             "/admin",
		ThemePreset:           "classic",
		GridColumns:           0,
		IconMode:              "cached",
		EnableShortlink:       true,
		EnableIframeEmbed:     true,
		DefaultCatelogId:      0,
		LayoutWidth:           "normal",
	}
}

func nullBool(v sql.NullBool, fallback bool) bool {
	if !v.Valid {
		return fallback
	}
	return v.Bool
}

func nullStr(v sql.NullString, fallback string) string {
	if !v.Valid {
		return fallback
	}
	return v.String
}

func nullInt(v sql.NullInt64, fallback int) int {
	if !v.Valid {
		return fallback
	}
	return int(v.Int64)
}

func GetSetting() types.Setting {
	query := "SELECT " +
		"`id`, `favicon`, `title`, `govRecord`, `logo192`, `logo512`, " +
		"`hideAdmin`, `hideGithub`, `hideToggleJumpTarget`, `jumpTargetBlank`, " +
		"`hideThemeSwitch`, `disableTimeBasedTheme`, `defaultTheme`, " +
		"`enableSearchEngine`, `privateMode`, `customCSS`, `customHeader`, `customFooter`, `faviconFallback`, " +
		"`adminPath`, `themePreset`, `gridColumns`, `iconMode`, `enableShortlink`, `enableIframeEmbed`, `defaultCatelogId`, `layoutWidth` " +
		"FROM `nav_setting` ORDER BY `id` ASC LIMIT 1"

	var (
		id                    int
		favicon, title        sql.NullString
		govRecord             sql.NullString
		logo192, logo512      sql.NullString
		hideAdmin, hideGithub sql.NullBool
		hideToggleJumpTarget  sql.NullBool
		jumpTargetBlank       sql.NullBool
		hideThemeSwitch       sql.NullBool
		disableTimeBasedTheme sql.NullBool
		defaultTheme          sql.NullString
		enableSearchEngine    sql.NullBool
		privateMode           sql.NullBool
		customCSS             sql.NullString
		customHeader          sql.NullString
		customFooter          sql.NullString
		faviconFallback       sql.NullString
		adminPath             sql.NullString
		themePreset           sql.NullString
		gridColumns           sql.NullInt64
		iconMode              sql.NullString
		enableShortlink       sql.NullBool
		enableIframeEmbed     sql.NullBool
		defaultCatelogId      sql.NullInt64
		layoutWidth           sql.NullString
	)

	err := database.DB.QueryRow(query).Scan(
		&id, &favicon, &title, &govRecord, &logo192, &logo512,
		&hideAdmin, &hideGithub, &hideToggleJumpTarget, &jumpTargetBlank,
		&hideThemeSwitch, &disableTimeBasedTheme, &defaultTheme,
		&enableSearchEngine, &privateMode, &customCSS, &customHeader, &customFooter, &faviconFallback,
		&adminPath, &themePreset, &gridColumns, &iconMode, &enableShortlink, &enableIframeEmbed,
		&defaultCatelogId, &layoutWidth,
	)
	if err != nil {
		logger.LogError("获取配置失败: %s", err)
		return defaultSetting()
	}

	dt := nullStr(defaultTheme, "system")
	if dt == "" {
		dt = "system"
	}
	ff := nullStr(faviconFallback, "letter")
	if ff == "" {
		ff = "letter"
	}
	ap := nullStr(adminPath, "/admin")
	if adminPathOverride != "" {
		if norm, nerr := NormalizeAdminPath(adminPathOverride); nerr == nil {
			ap = norm
		}
	} else if norm, nerr := NormalizeAdminPath(ap); nerr == nil {
		ap = norm
	} else {
		ap = "/admin"
	}
	tp := nullStr(themePreset, "classic")
	if tp == "" {
		tp = "classic"
	}
	im := nullStr(iconMode, "cached")
	if im != "cached" && im != "direct" && im != "none" {
		im = "cached"
	}
	cols := nullInt(gridColumns, 0)
	if cols < 0 || cols > 8 {
		cols = 0
	}

	lw := nullStr(layoutWidth, "normal")
	if lw != "normal" && lw != "wide" && lw != "full" {
		lw = "normal"
	}

	return types.Setting{
		Id:                    id,
		Favicon:               nullStr(favicon, "favicon.ico"),
		Title:                 nullStr(title, "Van Nav"),
		GovRecord:             nullStr(govRecord, ""),
		Logo192:               nullStr(logo192, "logo192.png"),
		Logo512:               nullStr(logo512, "logo512.png"),
		HideAdmin:             nullBool(hideAdmin, false),
		HideGithub:            nullBool(hideGithub, false),
		HideToggleJumpTarget:  nullBool(hideToggleJumpTarget, false),
		JumpTargetBlank:       nullBool(jumpTargetBlank, true),
		HideThemeSwitch:       nullBool(hideThemeSwitch, false),
		DisableTimeBasedTheme: nullBool(disableTimeBasedTheme, false),
		DefaultTheme:          dt,
		EnableSearchEngine:    nullBool(enableSearchEngine, true),
		PrivateMode:           nullBool(privateMode, false),
		CustomCSS:             nullStr(customCSS, ""),
		CustomHeader:          nullStr(customHeader, ""),
		CustomFooter:          nullStr(customFooter, ""),
		FaviconFallback:       ff,
		AdminPath:             ap,
		ThemePreset:           tp,
		GridColumns:           cols,
		IconMode:              im,
		EnableShortlink:       nullBool(enableShortlink, true),
		EnableIframeEmbed:     nullBool(enableIframeEmbed, true),
		DefaultCatelogId:      nullInt(defaultCatelogId, 0),
		LayoutWidth:           lw,
	}
}

func UpdateSetting(data types.Setting) error {
	return updateSetting(database.DB, data)
}

func updateSetting(db settingsWriter, data types.Setting) error {
	if data.DefaultTheme == "" {
		data.DefaultTheme = "system"
	}
	if data.FaviconFallback == "" {
		data.FaviconFallback = "letter"
	}
	normAdminPath, err := NormalizeAdminPath(data.AdminPath)
	if err != nil {
		return err
	}
	data.AdminPath = normAdminPath

	if data.ThemePreset == "" {
		data.ThemePreset = "classic"
	}
	if data.IconMode != "cached" && data.IconMode != "direct" && data.IconMode != "none" {
		data.IconMode = "cached"
	}
	if data.GridColumns < 0 || data.GridColumns > 8 {
		data.GridColumns = 0
	}
	if data.LayoutWidth != "normal" && data.LayoutWidth != "wide" && data.LayoutWidth != "full" {
		data.LayoutWidth = "normal"
	}

	var firstId int
	if err := db.QueryRow("SELECT `id` FROM `nav_setting` ORDER BY `id` ASC LIMIT 1").Scan(&firstId); err != nil {
		return err
	}

	query := "UPDATE `nav_setting` SET " +
		"`favicon` = ?, `title` = ?, `govRecord` = ?, `logo192` = ?, `logo512` = ?, " +
		"`hideAdmin` = ?, `hideGithub` = ?, `hideToggleJumpTarget` = ?, `jumpTargetBlank` = ?, " +
		"`hideThemeSwitch` = ?, `disableTimeBasedTheme` = ?, `defaultTheme` = ?, " +
		"`enableSearchEngine` = ?, `privateMode` = ?, `customCSS` = ?, `customHeader` = ?, `customFooter` = ?, `faviconFallback` = ?, " +
		"`adminPath` = ?, `themePreset` = ?, `gridColumns` = ?, `iconMode` = ?, `enableShortlink` = ?, `enableIframeEmbed` = ?, " +
		"`defaultCatelogId` = ?, `layoutWidth` = ? " +
		"WHERE `id` = ?"

	_, err = db.Exec(
		query,
		data.Favicon, data.Title, data.GovRecord, data.Logo192, data.Logo512,
		data.HideAdmin, data.HideGithub, data.HideToggleJumpTarget, data.JumpTargetBlank,
		data.HideThemeSwitch, data.DisableTimeBasedTheme, data.DefaultTheme,
		data.EnableSearchEngine, data.PrivateMode, data.CustomCSS, data.CustomHeader, data.CustomFooter, data.FaviconFallback,
		data.AdminPath, data.ThemePreset, data.GridColumns, data.IconMode, data.EnableShortlink, data.EnableIframeEmbed,
		data.DefaultCatelogId, data.LayoutWidth,
		firstId,
	)
	return err
}
