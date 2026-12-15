package service

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"

	"github.com/google/uuid"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

var shortCodeRe = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func normalizeTags(raw []string) []string {
	if len(raw) == 0 {
		return []string{}
	}
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, t := range raw {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		key := strings.ToLower(t)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, t)
	}
	return out
}

func encodeTags(tags []string) string {
	b, err := json.Marshal(normalizeTags(tags))
	if err != nil {
		return "[]"
	}
	return string(b)
}

func decodeTags(raw string) []string {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "[]" {
		return []string{}
	}
	var out []string
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return []string{}
	}
	return normalizeTags(out)
}

func normalizeOpenMode(mode string) string {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "blank", "self", "iframe":
		return strings.ToLower(strings.TrimSpace(mode))
	default:
		return "default"
	}
}

func normalizeShortCode(code string) (string, error) {
	code = strings.TrimSpace(code)
	code = strings.TrimPrefix(code, "/")
	if code == "" {
		return "", nil
	}
	if !shortCodeRe.MatchString(code) {
		return "", fmt.Errorf("短链仅支持字母、数字、下划线和连字符（1-64位）")
	}
	return code, nil
}

func ensureUniqueShortCode(tx *sql.Tx, code string, excludeToolId int) error {
	if code == "" {
		return nil
	}
	var existingId int
	err := tx.QueryRow(
		"SELECT `id` FROM `nav_table` WHERE LOWER(`shortCode`) = LOWER(?) AND `id` != ? LIMIT 1",
		code, excludeToolId,
	).Scan(&existingId)
	if err == nil {
		return fmt.Errorf("短链 %q 已被其他工具占用", code)
	}
	if err != sql.ErrNoRows {
		return err
	}
	return nil
}

func resolveToolCategory(catelogName string, catelogId *int) (string, int) {
	cid := intPtrValue(catelogId)
	catelogName = strings.TrimSpace(catelogName)

	if cid > 0 {
		if c, err := GetCatelogById(cid); err == nil {
			return c.Name, c.Id
		}
	}
	if catelogName != "" {
		// Support slash-separated category paths like "开发/云服务" if user passes them
		if strings.Contains(catelogName, "/") {
			parts := strings.Split(catelogName, "/")
			if leafId, leafName, _, err := EnsureCatelogPath(parts, false); err == nil && leafId > 0 {
				return leafName, leafId
			}
		}
		if id, err := AddCatelog(types.AddCatelogDto{Name: catelogName}); err == nil {
			return catelogName, int(id)
		}
	}
	return catelogName, cid
}

func ImportTools(data []types.Tool) error {
	// Resolve categories before taking the single SQLite connection.
	names := make([]string, len(data))
	ids := make([]int, len(data))
	for i, v := range data {
		names[i], ids[i] = resolveToolCategory(v.Catelog, v.CatelogId)
	}
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := NowUTC()
	for i, v := range data {
		catName, catId := names[i], ids[i]
		syncUuid := strings.TrimSpace(v.SyncUuid)
		if syncUuid == "" {
			syncUuid = uuid.NewString()
		}
		shortCode, err := normalizeShortCode(v.ShortCode)
		if err != nil {
			shortCode = ""
		}
		openMode := normalizeOpenMode(v.OpenMode)
		tagsJSON := encodeTags(v.Tags)

		if v.Id > 0 {
			var exists int
			err := tx.QueryRow("SELECT 1 FROM `nav_table` WHERE `id` = ? LIMIT 1", v.Id).Scan(&exists)
			if err == nil && exists == 1 {
				_, err = tx.Exec(
					"UPDATE `nav_table` SET `name` = ?, `catelog` = ?, `catelogId` = ?, `tags` = ?, `url` = ?, `internalUrl` = ?, `logo` = ?, `desc` = ?, `sort` = ?, `hide` = ?, `shortCode` = ?, `openMode` = ?, `updatedAt` = ?, `revision` = ? WHERE `id` = ?",
					v.Name, catName, catId, tagsJSON, v.Url, v.InternalUrl, v.Logo, v.Desc, v.Sort, v.Hide, shortCode, openMode, now, rev, v.Id,
				)
				if err != nil {
					return err
				}
				continue
			}
			_, err = tx.Exec(
				"INSERT INTO `nav_table` (`id`, `name`, `catelog`, `catelogId`, `tags`, `url`, `internalUrl`, `logo`, `desc`, `sort`, `hide`, `shortCode`, `openMode`, `syncUuid`, `updatedAt`, `revision`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				v.Id, v.Name, catName, catId, tagsJSON, v.Url, v.InternalUrl, v.Logo, v.Desc, v.Sort, v.Hide, shortCode, openMode, syncUuid, now, rev,
			)
			if err != nil {
				return err
			}
		} else {
			_, err = tx.Exec(
				"INSERT INTO `nav_table` (`name`, `catelog`, `catelogId`, `tags`, `url`, `internalUrl`, `logo`, `desc`, `sort`, `hide`, `shortCode`, `openMode`, `syncUuid`, `updatedAt`, `revision`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				v.Name, catName, catId, tagsJSON, v.Url, v.InternalUrl, v.Logo, v.Desc, v.Sort, v.Hide, shortCode, openMode, syncUuid, now, rev,
			)
			if err != nil {
				return err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	// Async bounded logo caching
	go func(items []types.Tool) {
		for _, v := range items {
			if strings.HasPrefix(v.Logo, "http://") || strings.HasPrefix(v.Logo, "https://") {
				UpdateImgAsync(v.Logo)
			}
		}
	}(data)
	return nil
}

func UpdateTool(data types.UpdateToolDto) error {
	if data.Id <= 0 {
		return fmt.Errorf("无效的工具 ID")
	}
	if strings.TrimSpace(data.Name) == "" {
		return fmt.Errorf("工具名称不能为空")
	}
	if strings.TrimSpace(data.Url) == "" && strings.TrimSpace(data.InternalUrl) == "" {
		return fmt.Errorf("外网网址与内网网址至少填写一项")
	}
	shortCode, err := normalizeShortCode(data.ShortCode)
	if err != nil {
		return err
	}
	catName, catId := resolveToolCategory(data.Catelog, data.CatelogId)
	openMode := normalizeOpenMode(data.OpenMode)
	tagsJSON := encodeTags(data.Tags)
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := ensureUniqueShortCode(tx, shortCode, data.Id); err != nil {
		return err
	}

	now := NowUTC()

	res, err := tx.Exec(
		"UPDATE `nav_table` SET `name` = ?, `url` = ?, `internalUrl` = ?, `logo` = ?, `catelog` = ?, `catelogId` = ?, `tags` = ?, `desc` = ?, `sort` = ?, `hide` = ?, `shortCode` = ?, `openMode` = ?, `updatedAt` = ?, `revision` = ? WHERE `id` = ?",
		data.Name, data.Url, data.InternalUrl, data.Logo, catName, catId, tagsJSON, data.Desc, data.Sort, data.Hide, shortCode, openMode, now, rev, data.Id,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if strings.HasPrefix(data.Logo, "http://") || strings.HasPrefix(data.Logo, "https://") {
		UpdateImgAsync(data.Logo)
	}
	return nil
}

func AddTool(data types.AddToolDto) (int64, error) {
	if strings.TrimSpace(data.Name) == "" {
		return 0, fmt.Errorf("工具名称不能为空")
	}
	if strings.TrimSpace(data.Url) == "" && strings.TrimSpace(data.InternalUrl) == "" {
		return 0, fmt.Errorf("外网网址与内网网址至少填写一项")
	}
	shortCode, err := normalizeShortCode(data.ShortCode)
	if err != nil {
		return 0, err
	}
	catName, catId := resolveToolCategory(data.Catelog, data.CatelogId)
	openMode := normalizeOpenMode(data.OpenMode)
	tagsJSON := encodeTags(data.Tags)
	syncUuid := strings.TrimSpace(data.SyncUuid)
	if syncUuid == "" {
		syncUuid = uuid.NewString()
	}
	tx, rev, err := beginRevision()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if data.SyncUuid != "" {
		var existing int64
		err = tx.QueryRow("SELECT `id` FROM `nav_table` WHERE `syncUuid`=? LIMIT 1", syncUuid).Scan(&existing)
		if err == nil {
			return existing, nil
		}
		if err != sql.ErrNoRows {
			return 0, err
		}
	}
	if err := ensureUniqueShortCode(tx, shortCode, 0); err != nil {
		return 0, err
	}

	now := NowUTC()

	res, err := tx.Exec(
		"INSERT INTO `nav_table` (`name`, `url`, `internalUrl`, `logo`, `catelog`, `catelogId`, `tags`, `desc`, `sort`, `hide`, `shortCode`, `openMode`, `syncUuid`, `updatedAt`, `revision`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		data.Name, data.Url, data.InternalUrl, data.Logo, catName, catId, tagsJSON, data.Desc, data.Sort, data.Hide, shortCode, openMode, syncUuid, now, rev,
	)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}

	if err = tx.Commit(); err != nil {
		return 0, err
	}
	logger.LogInfo("新增工具: %s (id=%d)", data.Name, id)

	if strings.HasPrefix(data.Logo, "http://") || strings.HasPrefix(data.Logo, "https://") {
		UpdateImgAsync(data.Logo)
	}
	return id, nil
}

// DeleteTool deletes a tool, cleans up orphaned cached logo in nav_img, and writes a sync tombstone.
func DeleteTool(id int) error {
	var (
		logo     sql.NullString
		syncUuid sql.NullString
	)
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = tx.QueryRow("SELECT COALESCE(`logo`, ''), COALESCE(`syncUuid`, '') FROM `nav_table` WHERE `id` = ?", id).Scan(&logo, &syncUuid); err != nil {
		return err
	}

	res, err := tx.Exec("DELETE FROM `nav_table` WHERE `id` = ?", id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}

	if err = recordTombstone(tx, "tool", syncUuid.String, rev); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if logo.String != "" {
		var stillUsed int
		if err := database.DB.QueryRow("SELECT COUNT(*) FROM `nav_table` WHERE `logo` = ?", logo.String).Scan(&stillUsed); err == nil && stillUsed == 0 {
			DeleteImgFromDB(logo.String)
		}
	}
	return nil
}

func scanTool(scanner interface{ Scan(...any) error }) (types.Tool, error) {
	var (
		t           types.Tool
		internalUrl sql.NullString
		logo        sql.NullString
		catelog     sql.NullString
		catelogId   sql.NullInt64
		tagsRaw     sql.NullString
		desc        sql.NullString
		sortVal     sql.NullInt64
		hide        sql.NullBool
		shortCode   sql.NullString
		openMode    sql.NullString
		syncUuid    sql.NullString
		updatedAt   sql.NullString
		revision    sql.NullInt64
	)
	err := scanner.Scan(
		&t.Id, &t.Name, &t.Url, &internalUrl, &logo,
		&catelog, &catelogId, &tagsRaw, &desc, &sortVal, &hide,
		&shortCode, &openMode, &syncUuid, &updatedAt, &revision,
	)
	if err != nil {
		return t, err
	}
	t.InternalUrl = internalUrl.String
	t.Logo = logo.String
	t.Catelog = catelog.String
	if catelogId.Valid && catelogId.Int64 > 0 {
		v := int(catelogId.Int64)
		t.CatelogId = &v
	}
	t.Tags = decodeTags(tagsRaw.String)
	t.Desc = desc.String
	if sortVal.Valid {
		t.Sort = int(sortVal.Int64)
	}
	if hide.Valid {
		t.Hide = hide.Bool
	}
	t.ShortCode = shortCode.String
	t.OpenMode = normalizeOpenMode(openMode.String)
	t.SyncUuid = syncUuid.String
	t.UpdatedAt = updatedAt.String
	if revision.Valid {
		t.Revision = revision.Int64
	}
	return t, nil
}

const selectToolColumns = "`id`, `name`, `url`, COALESCE(`internalUrl`, ''), COALESCE(`logo`, ''), COALESCE(`catelog`, ''), COALESCE(`catelogId`, 0), COALESCE(`tags`, '[]'), COALESCE(`desc`, ''), `sort`, `hide`, COALESCE(`shortCode`, ''), COALESCE(`openMode`, 'default'), COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, ''), COALESCE(`revision`, 0)"

func GetAllTool() []types.Tool {
	results := make([]types.Tool, 0)
	rows, err := database.DB.Query("SELECT " + selectToolColumns + " FROM `nav_table` ORDER BY `sort` ASC, `id` ASC")
	if err != nil {
		logger.LogError("查询工具列表失败: %v", err)
		return results
	}
	defer rows.Close()

	for rows.Next() {
		t, err := scanTool(rows)
		if err != nil {
			logger.LogError("读取工具行失败: %v", err)
			continue
		}
		results = append(results, t)
	}
	return results
}

func GetToolById(id int) (types.Tool, error) {
	row := database.DB.QueryRow("SELECT "+selectToolColumns+" FROM `nav_table` WHERE `id` = ?", id)
	return scanTool(row)
}

func GetToolBySyncUuid(syncUuid string) (types.Tool, error) {
	row := database.DB.QueryRow("SELECT "+selectToolColumns+" FROM `nav_table` WHERE `syncUuid` = ? LIMIT 1", syncUuid)
	return scanTool(row)
}

func GetToolByShortCode(code string) (types.Tool, error) {
	code = strings.TrimSpace(strings.TrimPrefix(code, "/"))
	if code == "" {
		return types.Tool{}, sql.ErrNoRows
	}
	row := database.DB.QueryRow("SELECT "+selectToolColumns+" FROM `nav_table` WHERE LOWER(`shortCode`) = LOWER(?) LIMIT 1", code)
	return scanTool(row)
}

func GetAllTags(tools []types.Tool) []string {
	seen := map[string]string{}
	for _, t := range tools {
		for _, tag := range t.Tags {
			k := strings.ToLower(tag)
			if _, ok := seen[k]; !ok {
				seen[k] = tag
			}
		}
	}
	out := make([]string, 0, len(seen))
	for _, v := range seen {
		out = append(out, v)
	}
	sort.Strings(out)
	return out
}

func SearchTools(query, catelog string, includeHidden bool) []types.Tool {
	return SearchToolsWithTag(query, catelog, "", includeHidden)
}

func SearchToolsWithTag(query, catelog, tag string, includeHidden bool) []types.Tool {
	all := GetAllTool()
	if !includeHidden {
		all = filterVisibleTools(all)
	}
	q := strings.ToLower(strings.TrimSpace(query))
	cat := strings.TrimSpace(catelog)
	tagFilter := strings.ToLower(strings.TrimSpace(tag))
	out := make([]types.Tool, 0, len(all))
	for _, t := range all {
		if cat != "" && t.Catelog != cat {
			continue
		}
		if tagFilter != "" {
			matched := false
			for _, tg := range t.Tags {
				if strings.ToLower(tg) == tagFilter {
					matched = true
					break
				}
			}
			if !matched {
				continue
			}
		}
		if q != "" {
			hay := strings.ToLower(t.Name + " " + t.Url + " " + t.InternalUrl + " " + t.Desc + " " + t.Catelog + " " + t.ShortCode + " " + strings.Join(t.Tags, " "))
			if !strings.Contains(hay, q) {
				continue
			}
		}
		out = append(out, t)
	}
	return out
}

func filterVisibleTools(tools []types.Tool) []types.Tool {
	cates := GetAllCatelog()
	hideCates := make(map[string]struct{})
	hideCateIds := make(map[int]struct{})
	for _, c := range cates {
		if c.Hide {
			hideCates[c.Name] = struct{}{}
			hideCateIds[c.Id] = struct{}{}
		}
	}
	out := make([]types.Tool, 0, len(tools))
	for _, t := range tools {
		_, hiddenByName := hideCates[t.Catelog]
		hiddenById := false
		if t.CatelogId != nil {
			_, hiddenById = hideCateIds[*t.CatelogId]
		}
		if !t.Hide && !hiddenByName && !hiddenById {
			out = append(out, t)
		}
	}
	return out
}

func GetToolLogoUrlById(id int) string {
	var logo sql.NullString
	if err := database.DB.QueryRow("SELECT `logo` FROM `nav_table` WHERE `id` = ?", id).Scan(&logo); err != nil {
		return ""
	}
	return logo.String
}

func UpdateToolIcon(id int64, logo string) {
	if logo == "" {
		return
	}
	if _, err := database.DB.Exec("UPDATE `nav_table` SET `logo` = ? WHERE `id` = ?", logo, id); err != nil {
		logger.LogError("更新工具图标失败 (id=%d): %v", id, err)
		return
	}
	UpdateImgAsync(logo)
}

func UpdateToolsSort(updates []types.UpdateToolsSortDto) error {
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := NowUTC()
	stmt, err := tx.Prepare("UPDATE `nav_table` SET `sort` = ?, `updatedAt` = ?, `revision` = ? WHERE `id` = ?")
	if err != nil {
		_ = tx.Rollback()
		return err
	}
	defer stmt.Close()

	for _, update := range updates {
		if _, err = stmt.Exec(update.Sort, now, rev, update.Id); err != nil {
			_ = tx.Rollback()
			return err
		}
	}
	return tx.Commit()
}
