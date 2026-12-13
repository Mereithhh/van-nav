package database

import (
	"fmt"
	"strings"
)

type Driver string

const (
	DriverSQLite Driver = "sqlite"
	DriverMySQL  Driver = "mysql"
)

var activeDriver Driver = DriverSQLite

func CurrentDriver() Driver {
	return activeDriver
}

func IsMySQL() bool {
	return activeDriver == DriverMySQL
}

func NormalizeDriver(raw string) (Driver, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "sqlite", "sqlite3":
		return DriverSQLite, nil
	case "mysql", "mariadb":
		return DriverMySQL, nil
	default:
		return "", fmt.Errorf("unsupported database driver %q (expected sqlite or mysql/mariadb)", raw)
	}
}

func columnExists(tableName string, columnName string) bool {
	var count int
	if IsMySQL() {
		query := `SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`
		if err := DB.QueryRow(query, tableName, columnName).Scan(&count); err != nil {
			return false
		}
		return count > 0
	}
	query := `SELECT COUNT(*) FROM pragma_table_info(?) WHERE name=?`
	if err := DB.QueryRow(query, tableName, columnName).Scan(&count); err != nil {
		return false
	}
	return count > 0
}

func ensureColumn(table, column, sqliteDef, mysqlDef string) error {
	if columnExists(table, column) {
		return nil
	}
	colDef := sqliteDef
	if IsMySQL() {
		colDef = mysqlDef
	}
	_, err := DB.Exec(fmt.Sprintf("ALTER TABLE `%s` ADD COLUMN `%s` %s;", table, column, colDef))
	return err
}

func indexExists(tableName, indexName string) bool {
	if !IsMySQL() {
		return false
	}
	var count int
	query := `SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?`
	if err := DB.QueryRow(query, tableName, indexName).Scan(&count); err != nil {
		return false
	}
	return count > 0
}

func ensureIndex(tableName, indexName, columnsSQL string) error {
	if IsMySQL() {
		if indexExists(tableName, indexName) {
			return nil
		}
		_, err := DB.Exec(fmt.Sprintf("CREATE INDEX `%s` ON `%s` (%s);", indexName, tableName, columnsSQL))
		return err
	}
	_, err := DB.Exec(fmt.Sprintf("CREATE INDEX IF NOT EXISTS `%s` ON `%s` (%s);", indexName, tableName, columnsSQL))
	return err
}

func UpsertMeta(key, value string) error {
	if IsMySQL() {
		_, err := DB.Exec(
			"INSERT INTO `nav_meta` (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)",
			key, value,
		)
		return err
	}
	_, err := DB.Exec(
		"INSERT INTO `nav_meta` (`key`, `value`) VALUES (?, ?) ON CONFLICT(`key`) DO UPDATE SET `value` = excluded.`value`",
		key, value,
	)
	return err
}
