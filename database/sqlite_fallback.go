//go:build mips || mipsle || mips64 || mips64le

package database

import (
	"database/sql"

	_ "github.com/ncruces/go-sqlite3/driver"
	_ "github.com/ncruces/go-sqlite3/embed"
)

func openSQLite(dbFile string) (*sql.DB, error) {
	dsn := "file:" + dbFile + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
	if dbFile == ":memory:" {
		dsn = ":memory:"
	}
	return sql.Open("sqlite3", dsn)
}
