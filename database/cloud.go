package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/go-sql-driver/mysql"
	"github.com/mereith/nav/utils"
)

func (cfg Config) validate(drv Driver) error {
	switch cfg.Cloud {
	case "vercel", "cloudflare":
		if drv != DriverMySQL {
			return errors.New("stateless deployments require external MySQL")
		}
	case "render", "":
	default:
		return errors.New("unsupported VAN_NAV_CLOUD")
	}
	p := cfg.InitialAdminPassword
	if cfg.Cloud != "" || p != "" {
		if len(strings.TrimSpace(p)) < 12 || len(p) > 72 || strings.TrimSpace(p) != p {
			return errors.New("VAN_NAV_ADMIN_PASSWORD must be 12–72 bytes without surrounding whitespace")
		}
	}
	return nil
}

func initializeSchema(cfg Config, drv Driver) error {
	if drv == DriverMySQL {
		if err := initializeMySQL(cfg); err != nil {
			return err
		}
	} else if err := migrateAndSeed(cfg, drv); err != nil {
		return err
	}
	if cfg.Cloud != "" {
		// Never expose a reused local database with its original default login.
		var stored string
		err := DB.QueryRow("SELECT `password` FROM `nav_user` WHERE `name`='admin' LIMIT 1").Scan(&stored)
		if err != nil && err != sql.ErrNoRows {
			return err
		}
		if ok, _ := utils.VerifyPassword(stored, "admin"); ok {
			return errors.New("change the existing default admin password before cloud deployment")
		}
	}
	return nil
}

// Bump this when changing the MySQL schema or backfills. Warm databases
// skip DDL and full-table scans on every serverless cold start.
const mysqlSchemaVersion = "3.4.0"

func schemaReady() (bool, error) {
	v, err := GetMeta("mysql_schema")
	var me *mysql.MySQLError
	if errors.As(err, &me) && me.Number == 1146 {
		return false, nil
	}
	return v == mysqlSchemaVersion, err
}

func initializeMySQL(cfg Config) error {
	if ready, err := schemaReady(); err != nil || ready {
		return err
	}
	// MySQL advisory locks are scoped to one connection, including across DDL.
	ctx := context.Background()
	conn, err := DB.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	const lock = "CONCAT('van-nav:', MD5(DATABASE()))"
	var acquired int
	if err = conn.QueryRowContext(ctx, "SELECT GET_LOCK("+lock+", 30)").Scan(&acquired); err != nil {
		return fmt.Errorf("mysql initialization lock: %w", err)
	}
	if acquired != 1 {
		return errors.New("mysql initialization lock timed out")
	}
	defer conn.ExecContext(ctx, "SELECT RELEASE_LOCK("+lock+")")
	if ready, err := schemaReady(); err != nil || ready {
		return err
	}
	if err := migrateAndSeed(cfg, DriverMySQL); err != nil {
		return err
	}
	if _, err := GetOrCreateMeta("jwt_secret", utils.RandomJWTKey); err != nil {
		return err
	}
	return UpsertMeta("mysql_schema", mysqlSchemaVersion)
}
