//go:build !mips && !mipsle && !mips64 && !mips64le

package database

import (
	"database/sql"

	_ "modernc.org/sqlite"
)

func openSQLite(dbFile string) (*sql.DB, error) {
	dsn := dbFile + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
	return sql.Open("sqlite", dsn)
}
