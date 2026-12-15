package service

import (
	"database/sql"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

func intPtrValue(p *int) int {
	if p == nil || *p <= 0 {
		return 0
	}
	return *p
}

func toNullableParentId(v int) *int {
	if v <= 0 {
		return nil
	}
	cp := v
	return &cp
}

type rowQuerier interface{ QueryRow(string, ...any) *sql.Row }

func wouldCreateCatelogCycle(q rowQuerier, id int, candidateParentId int) bool {
	if candidateParentId <= 0 {
		return false
	}
	if id == candidateParentId {
		return true
	}
	visited := map[int]bool{id: true}
	cursor := candidateParentId
	for cursor > 0 {
		if visited[cursor] {
			return true
		}
		visited[cursor] = true
		var nextParent sql.NullInt64
		if err := q.QueryRow("SELECT COALESCE(`parentId`, 0) FROM `nav_catelog` WHERE `id` = ?", cursor).Scan(&nextParent); err != nil {
			break
		}
		cursor = int(nextParent.Int64)
	}
	return false
}

func UpdateCatelog(data types.UpdateCatelogDto) error {
	data.Name = strings.TrimSpace(data.Name)
	if data.Name == "" {
		return fmt.Errorf("分类名称不能为空")
	}

	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var oldName string
	if err := tx.QueryRow("SELECT `name` FROM `nav_catelog` WHERE `id` = ?", data.Id).Scan(&oldName); err != nil {
		return fmt.Errorf("未找到该分类: %w", err)
	}

	parentId := intPtrValue(data.ParentId)
	if wouldCreateCatelogCycle(tx, data.Id, parentId) {
		return fmt.Errorf("不能将分类设置为自身或子分类的下级")
	}

	now := NowUTC()
	if _, err = tx.Exec(
		"UPDATE `nav_catelog` SET `name` = ?, `parentId` = ?, `sort` = ?, `hide` = ?, `updatedAt` = ?, `revision` = ? WHERE `id` = ?",
		data.Name, parentId, data.Sort, data.Hide, now, rev, data.Id,
	); err != nil {
		return err
	}

	if oldName != data.Name {
		if _, err = tx.Exec(
			"UPDATE `nav_table` SET `catelog` = ?, `updatedAt` = ?, `revision` = ? WHERE `catelogId` = ? OR (`catelogId` = 0 AND `catelog` = ?)",
			data.Name, now, rev, data.Id, oldName,
		); err != nil {
			return err
		}
	}

	err = tx.Commit()
	return err
}

func AddCatelog(data types.AddCatelogDto) (int64, error) {
	data.Name = strings.TrimSpace(data.Name)
	if data.Name == "" {
		return 0, fmt.Errorf("分类名称不能为空")
	}
	parentId := intPtrValue(data.ParentId)

	tx, rev, err := beginRevision()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	// Deduplicate only within the same parent level so nested categories can reuse leaf names (e.g. Work/Docs & Personal/Docs)
	var existingId int64
	err = tx.QueryRow(
		"SELECT `id` FROM `nav_catelog` WHERE `name` = ? AND COALESCE(`parentId`, 0) = ? LIMIT 1",
		data.Name, parentId,
	).Scan(&existingId)
	if err == nil {
		return existingId, nil
	}
	if err != sql.ErrNoRows {
		return 0, err
	}

	syncUuid := strings.TrimSpace(data.SyncUuid)
	if syncUuid == "" {
		syncUuid = uuid.NewString()
	}
	if data.SyncUuid != "" {
		err = tx.QueryRow("SELECT `id` FROM `nav_catelog` WHERE `syncUuid`=? LIMIT 1", syncUuid).Scan(&existingId)
		if err == nil {
			return existingId, nil
		}
		if err != sql.ErrNoRows {
			return 0, err
		}
	}
	now := NowUTC()

	res, err := tx.Exec(
		"INSERT INTO `nav_catelog` (`name`, `parentId`, `sort`, `hide`, `syncUuid`, `updatedAt`, `revision`) VALUES (?, ?, ?, ?, ?, ?, ?)",
		data.Name, parentId, data.Sort, data.Hide, syncUuid, now, rev,
	)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}
	return id, tx.Commit()
}

// EnsureCatelogPath creates or resolves a nested path like ["Dev", "Cloud", "AWS"] and returns (leafId, leafName, createdCount).
func EnsureCatelogPath(segments []string, hide bool) (int, string, int, error) {
	clean := make([]string, 0, len(segments))
	for _, s := range segments {
		s = strings.TrimSpace(s)
		if s != "" {
			clean = append(clean, s)
		}
	}
	if len(clean) == 0 {
		return 0, "", 0, nil
	}

	parentId := 0
	created := 0
	var lastId int
	var lastName string
	for _, seg := range clean {
		var existingId int
		err := database.DB.QueryRow(
			"SELECT `id` FROM `nav_catelog` WHERE `name` = ? AND COALESCE(`parentId`, 0) = ? LIMIT 1",
			seg, parentId,
		).Scan(&existingId)
		if err == nil {
			lastId = existingId
			lastName = seg
			parentId = existingId
			continue
		}
		if err != sql.ErrNoRows {
			return 0, "", created, err
		}
		var pidPtr *int
		if parentId > 0 {
			p := parentId
			pidPtr = &p
		}
		newId, err := AddCatelog(types.AddCatelogDto{
			Name:     seg,
			ParentId: pidPtr,
			Hide:     hide,
		})
		if err != nil {
			return 0, "", created, err
		}
		created++
		lastId = int(newId)
		lastName = seg
		parentId = int(newId)
	}
	return lastId, lastName, created, nil
}

// DeleteCatelog deletes a category by id, re-parents direct children to its parent, and records a sync tombstone.
func DeleteCatelog(id int) error {
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := NowUTC()
	var syncUuid, parentName, name string
	var parentId int
	var hidden bool
	err = tx.QueryRow("SELECT COALESCE(c.`syncUuid`, ''), COALESCE(p.`id`, 0), COALESCE(p.`name`, ''), c.`name`, COALESCE(c.`hide`, 0) FROM `nav_catelog` c LEFT JOIN `nav_catelog` p ON c.`parentId`=p.`id` WHERE c.`id`=?", id).Scan(&syncUuid, &parentId, &parentName, &name, &hidden)
	if err == sql.ErrNoRows {
		return fmt.Errorf("分类不存在")
	}
	if err != nil {
		return err
	}

	// Keep direct bookmarks alongside promoted children. Preserve inherited
	// privacy when removing the category that supplied it.
	if _, err = tx.Exec("UPDATE `nav_table` SET `catelogId`=?, `catelog`=?, `hide`=CASE WHEN ? THEN 1 ELSE `hide` END, `updatedAt`=?, `revision`=? WHERE `catelogId`=? OR (COALESCE(`catelogId`,0)=0 AND `catelog`=?)", parentId, parentName, hidden, now, rev, id, name); err != nil {
		return err
	}
	if _, err = tx.Exec("UPDATE `nav_setting` SET `defaultCatelogId`=? WHERE `defaultCatelogId`=?", parentId, id); err != nil {
		return err
	}

	// Re-parent child categories up one level so deleting a parent never orphans sub-trees
	if _, err = tx.Exec(
		"UPDATE `nav_catelog` SET `parentId` = ?, `hide`=CASE WHEN ? THEN 1 ELSE `hide` END, `updatedAt` = ?, `revision` = ? WHERE `parentId` = ?",
		parentId, hidden, now, rev, id,
	); err != nil {
		return err
	}

	res, err := tx.Exec("DELETE FROM `nav_catelog` WHERE `id` = ?", id)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		err = sql.ErrNoRows
		return fmt.Errorf("分类不存在")
	}

	if err = recordTombstone(tx, "catelog", syncUuid, rev); err != nil {
		return err
	}
	return tx.Commit()
}

func scanCatelog(scanner interface{ Scan(...any) error }) (types.Catelog, error) {
	var (
		c         types.Catelog
		parentId  sql.NullInt64
		sort      sql.NullInt64
		hide      sql.NullBool
		syncUuid  sql.NullString
		updatedAt sql.NullString
		revision  sql.NullInt64
	)
	if err := scanner.Scan(&c.Id, &c.Name, &parentId, &sort, &hide, &syncUuid, &updatedAt, &revision); err != nil {
		return c, err
	}
	if parentId.Valid && parentId.Int64 > 0 {
		c.ParentId = toNullableParentId(int(parentId.Int64))
	}
	if sort.Valid {
		c.Sort = int(sort.Int64)
	}
	if hide.Valid {
		c.Hide = hide.Bool
	}
	c.SyncUuid = syncUuid.String
	c.UpdatedAt = updatedAt.String
	if revision.Valid {
		c.Revision = revision.Int64
	}
	return c, nil
}

func GetAllCatelog() []types.Catelog {
	results := make([]types.Catelog, 0)
	rows, err := database.DB.Query(
		"SELECT `id`, `name`, COALESCE(`parentId`, 0), `sort`, `hide`, COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, ''), COALESCE(`revision`, 0) FROM `nav_catelog` ORDER BY `sort` ASC, `id` ASC",
	)
	if err != nil {
		logger.LogError("查询分类列表失败: %v", err)
		return results
	}
	defer rows.Close()

	for rows.Next() {
		c, err := scanCatelog(rows)
		if err != nil {
			logger.LogError("读取分类行失败: %v", err)
			continue
		}
		results = append(results, c)
	}
	return results
}

func GetCatelogById(id int) (types.Catelog, error) {
	row := database.DB.QueryRow(
		"SELECT `id`, `name`, COALESCE(`parentId`, 0), `sort`, `hide`, COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, ''), COALESCE(`revision`, 0) FROM `nav_catelog` WHERE `id` = ?",
		id,
	)
	return scanCatelog(row)
}

func GetCatelogBySyncUuid(syncUuid string) (types.Catelog, error) {
	row := database.DB.QueryRow(
		"SELECT `id`, `name`, COALESCE(`parentId`, 0), `sort`, `hide`, COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, ''), COALESCE(`revision`, 0) FROM `nav_catelog` WHERE `syncUuid` = ? LIMIT 1",
		syncUuid,
	)
	return scanCatelog(row)
}

// Attach a parent that arrived later in this batch only if the matching
// child is still unparented. Publish the change as a revision.
func linkPendingParent(id, parent int, uuid string) error {
	tx, rev, err := beginRevision()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if wouldCreateCatelogCycle(tx, id, parent) {
		return nil
	}
	result, err := tx.Exec("UPDATE `nav_catelog` SET `parentId`=?, `revision`=?, `updatedAt`=? WHERE `id`=? AND `syncUuid`=? AND COALESCE(`parentId`,0)=0", parent, rev, NowUTC(), id, uuid)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		return err
	}
	return tx.Commit()
}
