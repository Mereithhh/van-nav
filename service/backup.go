package service

import (
	"fmt"
	"strings"
	"time"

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
	if backup.Version <= 0 {
		return res, fmt.Errorf("无效的备份文件格式：缺少 version 字段")
	}

	// Preserve existing setting row id when updating setting
	if backup.Setting.Title != "" || backup.Setting.ThemePreset != "" || backup.Setting.AdminPath != "" {
		if err := UpdateSetting(backup.Setting); err != nil {
			return res, fmt.Errorf("恢复站点设置失败: %w", err)
		}
	}
	if err := UpdateSiteConfig(backup.SiteConfig); err != nil {
		return res, fmt.Errorf("恢复显示配置失败: %w", err)
	}

	// Clear existing domain tables (keep nav_user, nav_api_token, nav_meta intact so session never breaks)
	for _, table := range []string{"nav_table", "nav_catelog", "nav_search_engine", "nav_sync_tombstone"} {
		if _, err := database.DB.Exec("DELETE FROM `" + table + "`"); err != nil {
			return res, fmt.Errorf("清空 %s 失败: %w", table, err)
		}
	}

	// Restore categories in topological order so nested parentId references stay valid
	oldToNewCatID := make(map[int]int, len(backup.Catelogs))
	pending := make([]types.Catelog, len(backup.Catelogs))
	copy(pending, backup.Catelogs)

	for len(pending) > 0 {
		progressed := false
		nextPending := make([]types.Catelog, 0)
		for _, c := range pending {
			if c.ParentId != nil && *c.ParentId > 0 {
				if _, ok := oldToNewCatID[*c.ParentId]; !ok {
					nextPending = append(nextPending, c)
					continue
				}
			}
			var mappedParent *int
			if c.ParentId != nil && *c.ParentId > 0 {
				nid := oldToNewCatID[*c.ParentId]
				mappedParent = &nid
			}
			newId, err := AddCatelog(types.AddCatelogDto{
				Name:     c.Name,
				ParentId: mappedParent,
				Sort:     c.Sort,
				Hide:     c.Hide,
				SyncUuid: c.SyncUuid,
			})
			if err != nil {
				return res, fmt.Errorf("恢复分类 %q 失败: %w", c.Name, err)
			}
			if c.Id > 0 {
				oldToNewCatID[c.Id] = int(newId)
			}
			res.Catelogs++
			progressed = true
		}
		if !progressed {
			// Break any orphaned parent cycle by inserting remaining nodes at root
			for _, c := range nextPending {
				newId, err := AddCatelog(types.AddCatelogDto{
					Name:     c.Name,
					ParentId: nil,
					Sort:     c.Sort,
					Hide:     c.Hide,
					SyncUuid: c.SyncUuid,
				})
				if err != nil {
					return res, fmt.Errorf("恢复分类 %q 失败: %w", c.Name, err)
				}
				if c.Id > 0 {
					oldToNewCatID[c.Id] = int(newId)
				}
				res.Catelogs++
			}
			break
		}
		pending = nextPending
	}

	// Restore tools with remapped catelogId
	for _, t := range backup.Tools {
		var mappedCatID *int
		if t.CatelogId != nil && *t.CatelogId > 0 {
			if nid, ok := oldToNewCatID[*t.CatelogId]; ok {
				mappedCatID = &nid
			}
		}
		if _, err := AddTool(types.AddToolDto{
			Name:        t.Name,
			Url:         t.Url,
			InternalUrl: t.InternalUrl,
			Logo:        t.Logo,
			Catelog:     t.Catelog,
			CatelogId:   mappedCatID,
			Tags:        t.Tags,
			Desc:        t.Desc,
			Sort:        t.Sort,
			Hide:        t.Hide,
			ShortCode:   t.ShortCode,
			OpenMode:    t.OpenMode,
			SyncUuid:    t.SyncUuid,
		}); err != nil {
			return res, fmt.Errorf("恢复工具 %q 失败: %w", t.Name, err)
		}
		res.Tools++
	}

	// Restore search engines
	for _, e := range backup.SearchEngines {
		if _, err := database.AddSearchEngine(e); err != nil {
			return res, fmt.Errorf("恢复搜索引擎 %q 失败: %w", e.Name, err)
		}
		res.SearchEngines++
	}

	// Restore cached icons if present in backup
	if len(backup.Imgs) > 0 {
		if _, err := database.DB.Exec("DELETE FROM `nav_img`"); err != nil {
			return res, fmt.Errorf("清空图标缓存失败: %w", err)
		}
		for _, img := range backup.Imgs {
			if strings.TrimSpace(img.Url) == "" || strings.TrimSpace(img.Value) == "" {
				continue
			}
			if _, err := database.DB.Exec("INSERT INTO `nav_img` (`url`, `value`) VALUES (?, ?)", img.Url, img.Value); err != nil {
				logger.LogError("恢复图标缓存 %s 失败: %v", img.Url, err)
				continue
			}
			res.Imgs++
		}
	}

	NextSyncRevision()
	return res, nil
}
