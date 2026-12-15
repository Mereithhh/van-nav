package database

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"

	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/utils"
)

var DB *sql.DB

type Config struct {
	Driver               string
	DSN                  string
	Cloud                string
	InitialAdminPassword string
}

func InitDB() {
	if err := InitDBWithPath(filepath.Join("./data", "nav.db")); err != nil {
		logger.LogError("数据库初始化失败: %v", err)
		panic(err)
	}
}

func InitDBWithPath(dbFile string) error {
	return InitDBWithConfig(Config{
		Driver: string(DriverSQLite),
		DSN:    dbFile,
	})
}

func InitDBWithConfig(cfg Config) error {
	drv, err := NormalizeDriver(cfg.Driver)
	if err != nil {
		return err
	}
	if err := cfg.validate(drv); err != nil {
		return err
	}
	activeDriver = drv

	var db *sql.DB
	if drv == DriverMySQL {
		dsn := strings.TrimSpace(cfg.DSN)
		if dsn == "" {
			return fmt.Errorf("mysql/mariadb driver requires a non-empty --db-dsn or VAN_NAV_DB_DSN")
		}
		mc, err := mysql.ParseDSN(dsn)
		if err != nil || mc.DBName == "" {
			return fmt.Errorf("invalid MySQL DSN, specify a database name")
		}
		mc.ParseTime = true
		if mc.Timeout == 0 {
			mc.Timeout = 10 * time.Second
		}
		connector, err := mysql.NewConnector(mc)
		if err != nil {
			return fmt.Errorf("invalid MySQL connection options")
		}
		db = sql.OpenDB(connector)
		db.SetMaxOpenConns(16)
		db.SetMaxIdleConns(4)
		db.SetConnMaxLifetime(5 * time.Minute)
	} else {
		dbFile := cfg.DSN
		if dbFile == "" {
			dbFile = filepath.Join("./data", "nav.db")
		}
		if dbFile != ":memory:" {
			dir := filepath.Dir(dbFile)
			if dir != "" && dir != "." {
				utils.PathExistsOrCreate(dir)
			}
		}
		db, err = openSQLite(dbFile)
		if err != nil {
			return fmt.Errorf("open sqlite: %w", err)
		}
		// SQLite single-writer pool prevents SQLITE_BUSY under concurrent goroutines
		db.SetMaxOpenConns(1)
	}

	if err := db.Ping(); err != nil {
		_ = db.Close()
		return fmt.Errorf("ping %s: %w", drv, err)
	}
	DB = db

	if drv == DriverSQLite {
		_, _ = DB.Exec(`PRAGMA journal_mode=WAL;`)
		_, _ = DB.Exec(`PRAGMA busy_timeout=5000;`)
	}

	if err := initializeSchema(cfg, drv); err != nil {
		_ = db.Close()
		return err
	}

	// Persist JWT secret in nav_meta so logins survive restarts
	secret, err := GetOrCreateMeta("jwt_secret", utils.RandomJWTKey)
	if err != nil {
		return err
	}
	utils.SetJWTSecret(secret)
	utils.SetApiTokenChecker(HasApiToken)

	logger.LogInfo("数据库初始化成功 (%s) 💗", drv)
	return nil
}

func createTables(drv Driver) error {
	var stmts []string
	if drv == DriverMySQL {
		stmts = []string{
			"CREATE TABLE IF NOT EXISTS `nav_user` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `name` VARCHAR(191), `password` VARCHAR(255)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_setting` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `favicon` TEXT, `title` VARCHAR(255), `govRecord` TEXT, `logo192` TEXT, `logo512` TEXT, `hideAdmin` TINYINT(1) DEFAULT 0, `hideGithub` TINYINT(1) DEFAULT 0, `jumpTargetBlank` TINYINT(1) DEFAULT 1) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_table` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `name` VARCHAR(255), `url` TEXT, `internalUrl` TEXT, `logo` MEDIUMTEXT, `catelog` VARCHAR(191), `desc` TEXT, `sort` INT NOT NULL DEFAULT 0, `hide` TINYINT(1) NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_catelog` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `name` VARCHAR(191), `sort` INT NOT NULL DEFAULT 0, `hide` TINYINT(1) NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_api_token` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `name` VARCHAR(191), `value` TEXT, `disabled` INT DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_img` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `url` VARCHAR(512), `value` MEDIUMTEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_meta` (`key` VARCHAR(191) PRIMARY KEY, `value` TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_search_engine` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `name` VARCHAR(191) NOT NULL, `baseUrl` TEXT NOT NULL, `queryParam` VARCHAR(128) NOT NULL, `logo` TEXT, `sort` INT NOT NULL DEFAULT 0, `enabled` TINYINT(1) NOT NULL DEFAULT 1) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_site_config` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `noImageMode` TINYINT(1) NOT NULL DEFAULT 0, `compactMode` TINYINT(1) NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
			"CREATE TABLE IF NOT EXISTS `nav_sync_tombstone` (`id` BIGINT PRIMARY KEY AUTO_INCREMENT, `entityType` VARCHAR(32) NOT NULL, `syncUuid` VARCHAR(64) NOT NULL, `deletedAt` VARCHAR(64) NOT NULL, `revision` BIGINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
		}
	} else {
		stmts = []string{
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
				` + "`desc`" + ` TEXT,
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
				` + "`key`" + ` TEXT PRIMARY KEY,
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
			`CREATE TABLE IF NOT EXISTS nav_sync_tombstone (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				entityType TEXT NOT NULL,
				syncUuid TEXT NOT NULL,
				deletedAt TEXT NOT NULL,
				revision INTEGER NOT NULL DEFAULT 0
			);`,
		}
	}

	for _, s := range stmts {
		if _, err := DB.Exec(s); err != nil {
			return fmt.Errorf("create table: %w", err)
		}
	}
	return nil
}

func ensureV3Columns() error {
	migrations := [][4]string{
		// nav_setting v2 + v3
		{"nav_setting", "logo192", "TEXT DEFAULT 'logo192.png'", "TEXT"},
		{"nav_setting", "logo512", "TEXT DEFAULT 'logo512.png'", "TEXT"},
		{"nav_setting", "govRecord", "TEXT DEFAULT ''", "TEXT"},
		{"nav_setting", "jumpTargetBlank", "BOOLEAN DEFAULT 1", "TINYINT(1) DEFAULT 1"},
		{"nav_setting", "hideAdmin", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "hideGithub", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "hideToggleJumpTarget", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "hideThemeSwitch", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "disableTimeBasedTheme", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "defaultTheme", "TEXT DEFAULT 'system'", "VARCHAR(32) DEFAULT 'system'"},
		{"nav_setting", "enableSearchEngine", "BOOLEAN DEFAULT 1", "TINYINT(1) DEFAULT 1"},
		{"nav_setting", "privateMode", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_setting", "customCSS", "TEXT DEFAULT ''", "MEDIUMTEXT"},
		{"nav_setting", "customHeader", "TEXT DEFAULT ''", "MEDIUMTEXT"},
		{"nav_setting", "customFooter", "TEXT DEFAULT ''", "MEDIUMTEXT"},
		{"nav_setting", "faviconFallback", "TEXT DEFAULT 'letter'", "VARCHAR(512) DEFAULT 'letter'"},
		{"nav_setting", "adminPath", "TEXT DEFAULT '/admin'", "VARCHAR(128) DEFAULT '/admin'"},
		{"nav_setting", "themePreset", "TEXT DEFAULT 'classic'", "VARCHAR(64) DEFAULT 'classic'"},
		{"nav_setting", "gridColumns", "INTEGER DEFAULT 0", "INT DEFAULT 0"},
		{"nav_setting", "iconMode", "TEXT DEFAULT 'cached'", "VARCHAR(32) DEFAULT 'cached'"},
		{"nav_setting", "enableShortlink", "BOOLEAN DEFAULT 1", "TINYINT(1) DEFAULT 1"},
		{"nav_setting", "enableIframeEmbed", "BOOLEAN DEFAULT 1", "TINYINT(1) DEFAULT 1"},
		{"nav_setting", "defaultCatelogId", "INTEGER DEFAULT 0", "BIGINT DEFAULT 0"},
		{"nav_setting", "layoutWidth", "TEXT DEFAULT 'normal'", "VARCHAR(32) DEFAULT 'normal'"},

		// nav_table v2 + v3
		{"nav_table", "sort", "INTEGER DEFAULT 0", "INT DEFAULT 0"},
		{"nav_table", "hide", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_table", "internalUrl", "TEXT DEFAULT ''", "TEXT"},
		{"nav_table", "catelogId", "INTEGER DEFAULT 0", "BIGINT DEFAULT 0"},
		{"nav_table", "tags", "TEXT DEFAULT '[]'", "TEXT"},
		{"nav_table", "shortCode", "TEXT DEFAULT ''", "VARCHAR(128) DEFAULT ''"},
		{"nav_table", "openMode", "TEXT DEFAULT 'default'", "VARCHAR(32) DEFAULT 'default'"},
		{"nav_table", "syncUuid", "TEXT DEFAULT ''", "VARCHAR(64) DEFAULT ''"},
		{"nav_table", "updatedAt", "TEXT DEFAULT ''", "VARCHAR(64) DEFAULT ''"},
		{"nav_table", "revision", "INTEGER DEFAULT 0", "BIGINT DEFAULT 0"},

		// nav_catelog v2 + v3
		{"nav_catelog", "sort", "INTEGER NOT NULL DEFAULT 0", "INT NOT NULL DEFAULT 0"},
		{"nav_catelog", "hide", "BOOLEAN DEFAULT 0", "TINYINT(1) DEFAULT 0"},
		{"nav_catelog", "parentId", "INTEGER DEFAULT 0", "BIGINT DEFAULT 0"},
		{"nav_catelog", "syncUuid", "TEXT DEFAULT ''", "VARCHAR(64) DEFAULT ''"},
		{"nav_catelog", "updatedAt", "TEXT DEFAULT ''", "VARCHAR(64) DEFAULT ''"},
		{"nav_catelog", "revision", "INTEGER DEFAULT 0", "BIGINT DEFAULT 0"},

		// nav_site_config
		{"nav_site_config", "compactMode", "BOOLEAN NOT NULL DEFAULT 0", "TINYINT(1) NOT NULL DEFAULT 0"},
	}

	for _, m := range migrations {
		if err := ensureColumn(m[0], m[1], m[2], m[3]); err != nil {
			return fmt.Errorf("ensure column %s.%s: %w", m[0], m[1], err)
		}
	}
	return nil
}

func migrateAndSeed(cfg Config, drv Driver) error {
	if err := createTables(drv); err != nil {
		return err
	}

	if err := ensureV3Columns(); err != nil {
		return err
	}

	if err := runIdempotentMigrations(); err != nil {
		return err
	}

	if err := seedDefaults(cfg.InitialAdminPassword); err != nil {
		return err
	}

	// Clean up any blank category rows
	if _, err := DB.Exec("DELETE FROM `nav_catelog` WHERE `name` IS NULL OR TRIM(`name`) = ''"); err != nil {
		return err
	}

	return nil
}

func seedDefaults(password string) error {
	// Seed default admin user if empty
	var userCount int
	if err := DB.QueryRow("SELECT COUNT(*) FROM `nav_user`").Scan(&userCount); err != nil {
		return err
	}
	if userCount == 0 {
		if password == "" {
			password = "admin"
		}
		hashedPwd, err := utils.HashPassword(password)
		if err != nil {
			return fmt.Errorf("hash default password: %w", err)
		}
		if _, err := DB.Exec("INSERT INTO `nav_user` (`id`, `name`, `password`) VALUES (?, ?, ?)", utils.GenerateId(), "admin", hashedPwd); err != nil {
			return err
		}
	}

	// Seed default setting if empty
	var settingCount int
	if err := DB.QueryRow("SELECT COUNT(*) FROM `nav_setting`").Scan(&settingCount); err != nil {
		return err
	}
	if settingCount == 0 {
		if _, err := DB.Exec(
			"INSERT INTO `nav_setting` ("+
				"`favicon`, `title`, `govRecord`, `logo192`, `logo512`, "+
				"`hideAdmin`, `hideGithub`, `hideToggleJumpTarget`, `jumpTargetBlank`, "+
				"`hideThemeSwitch`, `disableTimeBasedTheme`, `defaultTheme`, "+
				"`enableSearchEngine`, `privateMode`, `customCSS`, `customHeader`, `customFooter`, `faviconFallback`, "+
				"`adminPath`, `themePreset`, `gridColumns`, `iconMode`, `enableShortlink`, `enableIframeEmbed`"+
				") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
			"favicon.ico", "Van Nav", "", "logo192.png", "logo512.png",
			false, false, false, true,
			false, false, "system",
			true, false, "", "", "", "letter",
			"/admin", "classic", 0, "cached", true, true,
		); err != nil {
			return err
		}
	}

	// Seed default search engines if empty
	var engineCount int
	if err := DB.QueryRow("SELECT COUNT(*) FROM `nav_search_engine`").Scan(&engineCount); err != nil {
		return err
	}
	if engineCount == 0 {
		defaults := []struct {
			name, baseUrl, queryParam, logo string
			sort                            int
		}{
			{"Google", "https://www.google.com/search", "q", "google.ico", 1},
			{"Bing", "https://cn.bing.com/search", "q", "bing.ico", 2},
			{"百度", "https://www.baidu.com/s", "wd", "baidu.ico", 3},
		}
		for _, e := range defaults {
			if _, err := DB.Exec(
				"INSERT INTO `nav_search_engine` (`name`, `baseUrl`, `queryParam`, `logo`, `sort`, `enabled`) VALUES (?, ?, ?, ?, ?, 1)",
				e.name, e.baseUrl, e.queryParam, e.logo, e.sort,
			); err != nil {
				return err
			}
		}
	}

	// Seed default site config if empty
	var siteCfgCount int
	if err := DB.QueryRow("SELECT COUNT(*) FROM `nav_site_config`").Scan(&siteCfgCount); err != nil {
		return err
	}
	if siteCfgCount == 0 {
		if _, err := DB.Exec("INSERT INTO `nav_site_config` (`noImageMode`, `compactMode`) VALUES (0, 0)"); err != nil {
			return err
		}
	}

	return nil
}
