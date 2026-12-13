package database

import (
	"database/sql"
	"fmt"
	"path/filepath"

	_ "modernc.org/sqlite"

	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/utils"
)

var DB *sql.DB

func columnExists(tableName string, columnName string) bool {
	query := `SELECT COUNT(*) FROM pragma_table_info(?) WHERE name=?`
	var count int
	if err := DB.QueryRow(query, tableName, columnName).Scan(&count); err != nil {
		return false
	}
	return count > 0
}

func ensureColumn(table, column, colDef string) error {
	if columnExists(table, column) {
		return nil
	}
	_, err := DB.Exec(fmt.Sprintf(`ALTER TABLE %s ADD COLUMN %s %s;`, table, column, colDef))
	return err
}

func InitDB() {
	if err := InitDBWithPath(filepath.Join("./data", "nav.db")); err != nil {
		logger.LogError("数据库初始化失败: %v", err)
		panic(err)
	}
}

func InitDBWithPath(dbFile string) error {
	dir := filepath.Dir(dbFile)
	if dir != "" && dir != "." {
		utils.PathExistsOrCreate(dir)
	}

	dsn := dbFile + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return fmt.Errorf("open sqlite: %w", err)
	}
	// SQLite single-writer pool prevents SQLITE_BUSY under concurrent goroutines
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		return fmt.Errorf("ping sqlite: %w", err)
	}
	DB = db

	// Ensure WAL & busy timeout explicitly
	_, _ = DB.Exec(`PRAGMA journal_mode=WAL;`)
	_, _ = DB.Exec(`PRAGMA busy_timeout=5000;`)

	stmts := []string{
		`CREATE TABLE IF NOT EXISTS nav_user (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT,
			password TEXT
		);`,
		`CREATE TABLE IF NOT EXISTS nav_setting (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			favicon TEXT,
			title TEXT,
			govRecord TEXT,
			logo192 TEXT,
			logo512 TEXT,
			hideAdmin BOOLEAN DEFAULT 0,
			hideGithub BOOLEAN DEFAULT 0,
			jumpTargetBlank BOOLEAN DEFAULT 1
		);`,
		`CREATE TABLE IF NOT EXISTS nav_table (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT,
			url TEXT,
			internalUrl TEXT DEFAULT '',
			logo TEXT,
			catelog TEXT,
			desc TEXT,
			sort INTEGER NOT NULL DEFAULT 0,
			hide BOOLEAN NOT NULL DEFAULT 0
		);`,
		`CREATE TABLE IF NOT EXISTS nav_catelog (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT,
			sort INTEGER NOT NULL DEFAULT 0,
			hide BOOLEAN NOT NULL DEFAULT 0
		);`,
		`CREATE TABLE IF NOT EXISTS nav_api_token (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT,
			value TEXT,
			disabled INTEGER DEFAULT 0
		);`,
		`CREATE TABLE IF NOT EXISTS nav_img (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			url TEXT,
			value TEXT
		);`,
		`CREATE TABLE IF NOT EXISTS nav_meta (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS nav_search_engine (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			baseUrl TEXT NOT NULL,
			queryParam TEXT NOT NULL,
			logo TEXT,
			sort INTEGER NOT NULL DEFAULT 0,
			enabled BOOLEAN NOT NULL DEFAULT 1
		);`,
		`CREATE TABLE IF NOT EXISTS nav_site_config (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			noImageMode BOOLEAN NOT NULL DEFAULT 0,
			compactMode BOOLEAN NOT NULL DEFAULT 0
		);`,
	}

	for _, s := range stmts {
		if _, err := DB.Exec(s); err != nil {
			return fmt.Errorf("create table: %w", err)
		}
	}

	// Idempotent schema upgrades for existing nav.db databases
	migrations := [][3]string{
		{"nav_setting", "logo192", "TEXT DEFAULT 'logo192.png'"},
		{"nav_setting", "logo512", "TEXT DEFAULT 'logo512.png'"},
		{"nav_setting", "govRecord", "TEXT DEFAULT ''"},
		{"nav_setting", "jumpTargetBlank", "BOOLEAN DEFAULT 1"},
		{"nav_setting", "hideAdmin", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "hideGithub", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "hideToggleJumpTarget", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "hideThemeSwitch", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "disableTimeBasedTheme", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "defaultTheme", "TEXT DEFAULT 'light'"},
		{"nav_setting", "enableSearchEngine", "BOOLEAN DEFAULT 1"},
		{"nav_setting", "privateMode", "BOOLEAN DEFAULT 0"},
		{"nav_setting", "customCSS", "TEXT DEFAULT ''"},
		{"nav_setting", "customHeader", "TEXT DEFAULT ''"},
		{"nav_setting", "customFooter", "TEXT DEFAULT ''"},
		{"nav_setting", "faviconFallback", "TEXT DEFAULT 'letter'"},
		{"nav_table", "sort", "INTEGER DEFAULT 0"},
		{"nav_table", "hide", "BOOLEAN DEFAULT 0"},
		{"nav_table", "internalUrl", "TEXT DEFAULT ''"},
		{"nav_catelog", "sort", "INTEGER NOT NULL DEFAULT 0"},
		{"nav_catelog", "hide", "BOOLEAN DEFAULT 0"},
		{"nav_site_config", "compactMode", "BOOLEAN NOT NULL DEFAULT 0"},
	}
	for _, m := range migrations {
		if err := ensureColumn(m[0], m[1], m[2]); err != nil {
			return fmt.Errorf("ensure column %s.%s: %w", m[0], m[1], err)
		}
	}

	if err := runIdempotentMigrations(); err != nil {
		return err
	}

	// Seed default admin user if empty
	var userCount int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM nav_user`).Scan(&userCount); err != nil {
		return err
	}
	if userCount == 0 {
		if _, err := DB.Exec(`INSERT INTO nav_user (id, name, password) VALUES (?, ?, ?)`, utils.GenerateId(), "admin", "admin"); err != nil {
			return err
		}
	}

	// Seed default setting if empty
	var settingCount int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM nav_setting`).Scan(&settingCount); err != nil {
		return err
	}
	if settingCount == 0 {
		if _, err := DB.Exec(`
			INSERT INTO nav_setting (
				favicon, title, govRecord, logo192, logo512,
				hideAdmin, hideGithub, jumpTargetBlank,
				hideThemeSwitch, disableTimeBasedTheme, defaultTheme,
				enableSearchEngine, privateMode, customCSS, customHeader, customFooter, faviconFallback
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			"favicon.ico", "Van Nav", "", "logo192.png", "logo512.png",
			false, false, true,
			false, false, "light",
			true, false, "", "", "", "letter",
		); err != nil {
			return err
		}
	}

	// Seed default search engines if empty
	var engineCount int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM nav_search_engine`).Scan(&engineCount); err != nil {
		return err
	}
	if engineCount == 0 {
		defaults := []struct {
			name, baseUrl, queryParam, logo string
			sort                            int
		}{
			{"百度", "https://www.baidu.com/s", "wd", "baidu.ico", 1},
			{"Bing", "https://cn.bing.com/search", "q", "bing.ico", 2},
			{"Google", "https://www.google.com/search", "q", "google.ico", 3},
		}
		for _, e := range defaults {
			if _, err := DB.Exec(
				`INSERT INTO nav_search_engine (name, baseUrl, queryParam, logo, sort, enabled) VALUES (?, ?, ?, ?, ?, 1)`,
				e.name, e.baseUrl, e.queryParam, e.logo, e.sort,
			); err != nil {
				return err
			}
		}
	}

	// Seed default site config if empty
	var siteCfgCount int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM nav_site_config`).Scan(&siteCfgCount); err != nil {
		return err
	}
	if siteCfgCount == 0 {
		if _, err := DB.Exec(`INSERT INTO nav_site_config (noImageMode, compactMode) VALUES (0, 0)`); err != nil {
			return err
		}
	}

	// Clean up any blank category rows
	_, _ = DB.Exec(`DELETE FROM nav_catelog WHERE name IS NULL OR TRIM(name) = ''`)

	// Persist JWT secret in nav_meta so logins survive restarts
	secret, err := GetOrCreateMeta("jwt_secret", utils.RandomJWTKey)
	if err != nil {
		return err
	}
	utils.SetJWTSecret(secret)
	utils.SetApiTokenChecker(HasApiToken)

	logger.LogInfo("数据库初始化成功💗")
	return nil
}
