package service

import (
	"database/sql"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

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
		DefaultTheme:          "light",
		EnableSearchEngine:    true,
		PrivateMode:           false,
		CustomCSS:             "",
		CustomHeader:          "",
		CustomFooter:          "",
		FaviconFallback:       "letter",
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

func GetSetting() types.Setting {
	query := `
		SELECT
			id, favicon, title, govRecord, logo192, logo512,
			hideAdmin, hideGithub, hideToggleJumpTarget, jumpTargetBlank,
			hideThemeSwitch, disableTimeBasedTheme, defaultTheme,
			enableSearchEngine, privateMode, customCSS, customHeader, customFooter, faviconFallback
		FROM nav_setting
		ORDER BY id ASC
		LIMIT 1;
	`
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
	)

	// Fixed #118: previously passed extra argument 0 to a 0-placeholder query
	err := database.DB.QueryRow(query).Scan(
		&id, &favicon, &title, &govRecord, &logo192, &logo512,
		&hideAdmin, &hideGithub, &hideToggleJumpTarget, &jumpTargetBlank,
		&hideThemeSwitch, &disableTimeBasedTheme, &defaultTheme,
		&enableSearchEngine, &privateMode, &customCSS, &customHeader, &customFooter, &faviconFallback,
	)
	if err != nil {
		logger.LogError("获取配置失败: %s", err)
		return defaultSetting()
	}

	dt := nullStr(defaultTheme, "light")
	if dt == "" {
		dt = "light"
	}
	ff := nullStr(faviconFallback, "letter")
	if ff == "" {
		ff = "letter"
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
	}
}

func UpdateSetting(data types.Setting) error {
	if data.DefaultTheme == "" {
		data.DefaultTheme = "light"
	}
	if data.FaviconFallback == "" {
		data.FaviconFallback = "letter"
	}
	query := `
		UPDATE nav_setting
		SET
			favicon = ?, title = ?, govRecord = ?, logo192 = ?, logo512 = ?,
			hideAdmin = ?, hideGithub = ?, hideToggleJumpTarget = ?, jumpTargetBlank = ?,
			hideThemeSwitch = ?, disableTimeBasedTheme = ?, defaultTheme = ?,
			enableSearchEngine = ?, privateMode = ?, customCSS = ?, customHeader = ?, customFooter = ?, faviconFallback = ?
		WHERE id = (SELECT id FROM nav_setting ORDER BY id ASC LIMIT 1);
	`
	_, err := database.DB.Exec(
		query,
		data.Favicon, data.Title, data.GovRecord, data.Logo192, data.Logo512,
		data.HideAdmin, data.HideGithub, data.HideToggleJumpTarget, data.JumpTargetBlank,
		data.HideThemeSwitch, data.DisableTimeBasedTheme, data.DefaultTheme,
		data.EnableSearchEngine, data.PrivateMode, data.CustomCSS, data.CustomHeader, data.CustomFooter, data.FaviconFallback,
	)
	return err
}
