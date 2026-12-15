package service

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

// IsKnownToolURL reports whether rawURL matches any stored tool's url, internalUrl, or logo.
// Used to ensure unauthenticated /api/img and /api/embed-check requests cannot be abused as open SSRF proxies.
func IsKnownToolURL(rawURL string) bool {
	u := strings.TrimSpace(rawURL)
	if u == "" || database.DB == nil {
		return false
	}
	var exists int
	err := database.DB.QueryRow(
		"SELECT 1 FROM `nav_table` WHERE `url` = ? OR `internalUrl` = ? OR `logo` = ? LIMIT 1",
		u, u, u,
	).Scan(&exists)
	return err == nil && exists == 1
}

// GetAllImgs returns all cached base64 images stored in nav_img.
func GetAllImgs() []types.Img {
	results := make([]types.Img, 0)
	rows, err := database.DB.Query("SELECT `id`, `url`, `value` FROM `nav_img` ORDER BY `id` ASC")
	if err != nil {
		logger.LogError("查询图标缓存失败: %v", err)
		return results
	}
	defer rows.Close()
	for rows.Next() {
		var img types.Img
		if err := rows.Scan(&img.Id, &img.Url, &img.Value); err != nil {
			continue
		}
		results = append(results, img)
	}
	return results
}

// ExportFullBackup exports a complete portable snapshot of Van Nav site data (excluding credentials/tokens).
func ExportFullBackup(includeImgs bool) types.SiteBackup {
	engines, err := database.GetAllSearchEngines()
	if err != nil {
		engines = make([]types.SearchEngine, 0)
	}
	var imgs []types.Img
	if includeImgs {
		imgs = GetAllImgs()
	} else {
		imgs = make([]types.Img, 0)
	}
	return types.SiteBackup{
		Version:       1,
		ExportedAt:    time.Now().UTC().Format(time.RFC3339),
		Setting:       GetSetting(),
		SiteConfig:    GetSiteConfig(),
		Catelogs:      GetAllCatelog(),
		Tools:         GetAllTool(),
		SearchEngines: engines,
		Imgs:          imgs,
	}
}

// RestoreFullBackup replaces site configuration, categories, tools, search engines, and cached icons
// from a previously exported SiteBackup while preserving user credentials and API tokens.
func RestoreFullBackup(backup types.SiteBackup) (types.SiteRestoreResult, error) {
	var res types.SiteRestoreResult
	if backup.Version != 1 || backup.Catelogs == nil || backup.Tools == nil || backup.SearchEngines == nil || backup.Setting == (types.Setting{}) || backup.SiteConfig.Id <= 0 {
		return res, fmt.Errorf("备份文件不完整或版本不支持，请使用整站导出的 JSON 文件")
	}
	cats := make(map[int]string)
	for _, c := range backup.Catelogs {
		if c.Id <= 0 || cats[c.Id] != "" || strings.TrimSpace(c.Name) == "" {
			return res, fmt.Errorf("分类 ID 或名称无效：%d", c.Id)
		}
		cats[c.Id] = c.Name
	}
	if id := backup.Setting.DefaultCatelogId; id > 0 && cats[id] == "" {
		backup.Setting.DefaultCatelogId = 0
	}

	// A restore is one sync revision. Never re-enter the global DB from inside
	// this transaction (SQLite can have just one connection).
	syncRevMu.Lock()
	defer syncRevMu.Unlock()
	tx, err := database.DB.Begin()
	if err != nil {
		return res, err
	}
	defer tx.Rollback()
	var rev int64
	if err = tx.QueryRow("SELECT `value` FROM `nav_meta` WHERE `key` = 'sync_revision'").Scan(&rev); err != nil {
		return res, err
	}
	rev++
	if _, err = tx.Exec("UPDATE `nav_meta` SET `value`=? WHERE `key` = 'sync_revision'", rev); err != nil {
		return res, err
	}
	if err = updateSetting(tx, backup.Setting); err != nil {
		return res, err
	}
	if err = updateSiteConfig(tx, backup.SiteConfig); err != nil {
		return res, err
	}
	for _, table := range []string{"nav_table", "nav_catelog", "nav_search_engine", "nav_sync_tombstone"} {
		if _, err = tx.Exec("DELETE FROM `" + table + "`"); err != nil {
			return res, err
		}
	}
	now := NowUTC()
	pending := append([]types.Catelog(nil), backup.Catelogs...)
	inserted := make(map[int]bool)
	for len(pending) > 0 {
		rest := pending[:0]
		for _, c := range pending {
			if c.ParentId != nil && *c.ParentId != 0 && !inserted[*c.ParentId] {
				rest = append(rest, c)
				continue
			}
			if c.SyncUuid == "" {
				c.SyncUuid = uuid.NewString()
			}
			if _, err = tx.Exec("INSERT INTO `nav_catelog` (`id`,`name`,`parentId`,`sort`,`hide`,`syncUuid`,`updatedAt`,`revision`) VALUES (?,?,?,?,?,?,?,?)", c.Id, c.Name, intPtrValue(c.ParentId), c.Sort, c.Hide, c.SyncUuid, now, rev); err != nil {
				return res, fmt.Errorf("恢复分类 %q 失败: %w", c.Name, err)
			}
			inserted[c.Id] = true
			res.Catelogs++
		}
		if len(rest) == len(pending) {
			return res, fmt.Errorf("分类存在循环引用或缺少上级分类")
		}
		pending = rest
	}
	codes := map[string]bool{}
	for _, t := range backup.Tools {
		if t.Id <= 0 || strings.TrimSpace(t.Name) == "" || (strings.TrimSpace(t.Url) == "" && strings.TrimSpace(t.InternalUrl) == "") {
			return res, fmt.Errorf("工具 %d 缺少有效 ID、名称或地址", t.Id)
		}
		if t.CatelogId != nil && *t.CatelogId != 0 {
			if inserted[*t.CatelogId] {
				t.Catelog = cats[*t.CatelogId]
			} else {
				// Older releases could leave dangling IDs after category deletion.
				t.CatelogId = nil
			}
		}
		code, err := normalizeShortCode(t.ShortCode)
		if err != nil || (code != "" && codes[strings.ToLower(code)]) {
			return res, fmt.Errorf("工具 %q 的短链无效或重复", t.Name)
		}
		codes[strings.ToLower(code)] = true
		if t.SyncUuid == "" {
			t.SyncUuid = uuid.NewString()
		}
		if _, err = tx.Exec("INSERT INTO `nav_table` (`id`, `name`, `catelog`, `catelogId`, `tags`, `url`, `internalUrl`, `logo`, `desc`, `sort`, `hide`, `shortCode`, `openMode`, `syncUuid`, `updatedAt`, `revision`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", t.Id, t.Name, t.Catelog, intPtrValue(t.CatelogId), encodeTags(t.Tags), t.Url, t.InternalUrl, t.Logo, t.Desc, t.Sort, t.Hide, code, normalizeOpenMode(t.OpenMode), t.SyncUuid, now, rev); err != nil {
			return res, fmt.Errorf("恢复工具 %q 失败: %w", t.Name, err)
		}
		res.Tools++
	}
	for _, e := range backup.SearchEngines {
		if _, err = tx.Exec("INSERT INTO `nav_search_engine` (`id`,`name`,`baseUrl`,`queryParam`,`logo`,`sort`,`enabled`) VALUES (?,?,?,?,?,?,?)", e.Id, e.Name, e.BaseUrl, e.QueryParam, e.Logo, e.Sort, e.Enabled); err != nil {
			return res, fmt.Errorf("恢复搜索引擎 %q 失败: %w", e.Name, err)
		}
		res.SearchEngines++
	}
	if len(backup.Imgs) > 0 {
		if _, err = tx.Exec("DELETE FROM `nav_img`"); err != nil {
			return res, err
		}
		for _, img := range backup.Imgs {
			if _, err = tx.Exec("INSERT INTO `nav_img` (`url`,`value`) VALUES (?,?)", img.Url, img.Value); err != nil {
				return res, err
			}
			res.Imgs++
		}
	}
	return res, tx.Commit()
}

type settingsWriter interface {
	Exec(string, ...any) (sql.Result, error)
	QueryRow(string, ...any) *sql.Row
}
