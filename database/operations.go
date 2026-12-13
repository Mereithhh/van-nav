package database

import (
	"database/sql"

	"github.com/mereith/nav/types"
)

func HasApiToken(token string) bool {
	if DB == nil || token == "" {
		return false
	}
	var exists int
	err := DB.QueryRow("SELECT 1 FROM `nav_api_token` WHERE `value` = ? AND `disabled` = 0 LIMIT 1", token).Scan(&exists)
	return err == nil && exists == 1
}

func GetOrCreateMeta(key string, generator func() string) (string, error) {
	var val string
	err := DB.QueryRow("SELECT `value` FROM `nav_meta` WHERE `key` = ?", key).Scan(&val)
	if err == nil && val != "" {
		return val, nil
	}
	if err != nil && err != sql.ErrNoRows {
		return "", err
	}
	val = generator()
	if err := UpsertMeta(key, val); err != nil {
		return "", err
	}
	return val, nil
}

func GetMeta(key string) (string, error) {
	var val string
	err := DB.QueryRow("SELECT `value` FROM `nav_meta` WHERE `key` = ?", key).Scan(&val)
	if err == sql.ErrNoRows {
		return "", nil
	}
	return val, err
}

func GetAllSearchEngines() ([]types.SearchEngine, error) {
	rows, err := DB.Query("SELECT `id`, `name`, `baseUrl`, `queryParam`, COALESCE(`logo`,''), COALESCE(`sort`,0), COALESCE(`enabled`,1) FROM `nav_search_engine` ORDER BY `sort` ASC, `id` ASC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	engines := make([]types.SearchEngine, 0)
	for rows.Next() {
		var e types.SearchEngine
		if err := rows.Scan(&e.Id, &e.Name, &e.BaseUrl, &e.QueryParam, &e.Logo, &e.Sort, &e.Enabled); err != nil {
			return nil, err
		}
		engines = append(engines, e)
	}
	return engines, nil
}

func GetEnabledSearchEngines() ([]types.SearchEngine, error) {
	rows, err := DB.Query("SELECT `id`, `name`, `baseUrl`, `queryParam`, COALESCE(`logo`,''), COALESCE(`sort`,0), COALESCE(`enabled`,1) FROM `nav_search_engine` WHERE `enabled` = 1 ORDER BY `sort` ASC, `id` ASC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	engines := make([]types.SearchEngine, 0)
	for rows.Next() {
		var e types.SearchEngine
		if err := rows.Scan(&e.Id, &e.Name, &e.BaseUrl, &e.QueryParam, &e.Logo, &e.Sort, &e.Enabled); err != nil {
			return nil, err
		}
		engines = append(engines, e)
	}
	return engines, nil
}

func AddSearchEngine(engine types.SearchEngine) (int64, error) {
	var maxSort int
	if err := DB.QueryRow("SELECT COALESCE(MAX(`sort`), 0) FROM `nav_search_engine`").Scan(&maxSort); err != nil {
		return 0, err
	}
	res, err := DB.Exec(
		"INSERT INTO `nav_search_engine` (`name`, `baseUrl`, `queryParam`, `logo`, `sort`, `enabled`) VALUES (?, ?, ?, ?, ?, ?)",
		engine.Name, engine.BaseUrl, engine.QueryParam, engine.Logo, maxSort+1, engine.Enabled,
	)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func UpdateSearchEngine(engine types.SearchEngine) error {
	_, err := DB.Exec(
		"UPDATE `nav_search_engine` SET `name` = ?, `baseUrl` = ?, `queryParam` = ?, `logo` = ?, `enabled` = ? WHERE `id` = ?",
		engine.Name, engine.BaseUrl, engine.QueryParam, engine.Logo, engine.Enabled, engine.Id,
	)
	return err
}

func DeleteSearchEngine(id int) error {
	_, err := DB.Exec("DELETE FROM `nav_search_engine` WHERE `id` = ?", id)
	return err
}

func UpdateSearchEngineSort(sortData []struct {
	Id   int `json:"id"`
	Sort int `json:"sort"`
}) error {
	tx, err := DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare("UPDATE `nav_search_engine` SET `sort` = ? WHERE `id` = ?")
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, item := range sortData {
		if _, err := stmt.Exec(item.Sort, item.Id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
