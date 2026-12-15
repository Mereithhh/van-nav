package service

import (
	"database/sql"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

func GetSiteConfig() types.SiteConfig {
	var (
		id          int
		noImageMode sql.NullBool
		compactMode sql.NullBool
	)
	err := database.DB.QueryRow("SELECT `id`, `noImageMode`, `compactMode` FROM `nav_site_config` ORDER BY `id` ASC LIMIT 1").
		Scan(&id, &noImageMode, &compactMode)
	if err != nil {
		logger.LogError("获取网站配置失败: %s", err)
		return types.SiteConfig{Id: 1}
	}
	return types.SiteConfig{
		Id:          id,
		NoImageMode: noImageMode.Valid && noImageMode.Bool,
		CompactMode: compactMode.Valid && compactMode.Bool,
	}
}

func UpdateSiteConfig(data types.SiteConfig) error {
	return updateSiteConfig(database.DB, data)
}

func updateSiteConfig(db settingsWriter, data types.SiteConfig) error {
	var firstId int
	if err := db.QueryRow("SELECT `id` FROM `nav_site_config` ORDER BY `id` ASC LIMIT 1").Scan(&firstId); err != nil {
		return err
	}
	_, err := db.Exec(
		"UPDATE `nav_site_config` SET `noImageMode` = ?, `compactMode` = ? WHERE `id` = ?",
		data.NoImageMode, data.CompactMode, firstId,
	)
	return err
}
