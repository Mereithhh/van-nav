package database

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// runIdempotentMigrations safely cleans up legacy leftovers (#75), normalizes NULLs (#104),
// creates indexes across SQLite & MySQL, and backfills v3 syncUuid & catelogId fields.
func runIdempotentMigrations() error {
	stmts := []string{
		"DROP TABLE IF EXISTS `nav_catelog_new`;",
		"UPDATE `nav_catelog` SET `sort` = 0 WHERE `sort` IS NULL;",
		"UPDATE `nav_catelog` SET `hide` = 0 WHERE `hide` IS NULL;",
		"UPDATE `nav_catelog` SET `parentId` = 0 WHERE `parentId` IS NULL;",
		"UPDATE `nav_table` SET `sort` = 0 WHERE `sort` IS NULL;",
		"UPDATE `nav_table` SET `hide` = 0 WHERE `hide` IS NULL;",
		"UPDATE `nav_table` SET `internalUrl` = '' WHERE `internalUrl` IS NULL;",
		"UPDATE `nav_table` SET `catelogId` = 0 WHERE `catelogId` IS NULL;",
		"UPDATE `nav_table` SET `tags` = '[]' WHERE `tags` IS NULL OR `tags` = '';",
		"UPDATE `nav_table` SET `shortCode` = '' WHERE `shortCode` IS NULL;",
		"UPDATE `nav_table` SET `openMode` = 'default' WHERE `openMode` IS NULL OR `openMode` = '';",
		"UPDATE `nav_setting` SET `adminPath` = '/admin' WHERE `adminPath` IS NULL OR `adminPath` = '';",
		"UPDATE `nav_setting` SET `themePreset` = 'classic' WHERE `themePreset` IS NULL OR `themePreset` = '';",
		"UPDATE `nav_setting` SET `iconMode` = 'cached' WHERE `iconMode` IS NULL OR `iconMode` = '';",
	}
	for _, s := range stmts {
		if _, err := DB.Exec(s); err != nil {
			return fmt.Errorf("migration failed (%s): %w", s, err)
		}
	}

	// Ensure indexes (dialect-aware for SQLite & MySQL)
	if IsMySQL() {
		if err := ensureIndex("nav_img", "idx_nav_img_url", "`url`(255)"); err != nil {
			return err
		}
	} else {
		if err := ensureIndex("nav_img", "idx_nav_img_url", "`url`"); err != nil {
			return err
		}
	}
	if err := ensureIndex("nav_table", "idx_nav_table_catelog", "`catelog`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_table", "idx_nav_table_catelog_id", "`catelogId`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_table", "idx_nav_table_short_code", "`shortCode`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_table", "idx_nav_table_sync_uuid", "`syncUuid`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_catelog", "idx_nav_catelog_parent", "`parentId`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_catelog", "idx_nav_catelog_sync_uuid", "`syncUuid`"); err != nil {
		return err
	}
	if err := ensureIndex("nav_sync_tombstone", "idx_nav_sync_tombstone_rev", "`revision`"); err != nil {
		return err
	}

	if err := backfillSyncMetadata(); err != nil {
		return err
	}
	return nil
}

func backfillSyncMetadata() error {
	now := time.Now().UTC().Format(time.RFC3339)

	// 1. Backfill catelog syncUuid & updatedAt
	catRows, err := DB.Query("SELECT `id`, COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, '') FROM `nav_catelog`")
	if err != nil {
		return err
	}
	type rowMeta struct {
		id        int
		syncUuid  string
		updatedAt string
	}
	var catUpdates []rowMeta
	for catRows.Next() {
		var r rowMeta
		if err := catRows.Scan(&r.id, &r.syncUuid, &r.updatedAt); err != nil {
			catRows.Close()
			return err
		}
		if r.syncUuid == "" || r.updatedAt == "" {
			if r.syncUuid == "" {
				r.syncUuid = uuid.NewString()
			}
			if r.updatedAt == "" {
				r.updatedAt = now
			}
			catUpdates = append(catUpdates, r)
		}
	}
	catRows.Close()
	if err := catRows.Err(); err != nil {
		return err
	}
	for _, u := range catUpdates {
		if _, err := DB.Exec("UPDATE `nav_catelog` SET `syncUuid` = ?, `updatedAt` = ? WHERE `id` = ?", u.syncUuid, u.updatedAt, u.id); err != nil {
			return err
		}
	}

	// Build name -> id map for backfilling nav_table.catelogId
	catNameToId := map[string]int{}
	nameRows, err := DB.Query("SELECT `id`, `name` FROM `nav_catelog` ORDER BY `id` ASC")
	if err != nil {
		return err
	}
	for nameRows.Next() {
		var id int
		var name string
		if err := nameRows.Scan(&id, &name); err != nil {
			nameRows.Close()
			return err
		}
		if _, exists := catNameToId[name]; !exists {
			catNameToId[name] = id
		}
	}
	nameRows.Close()
	if err := nameRows.Err(); err != nil {
		return err
	}
	// 2. Backfill tool syncUuid, updatedAt, and catelogId
	toolRows, err := DB.Query("SELECT `id`, COALESCE(`syncUuid`, ''), COALESCE(`updatedAt`, ''), COALESCE(`catelog`, ''), COALESCE(`catelogId`, 0) FROM `nav_table`")
	if err != nil {
		return err
	}
	type toolMeta struct {
		id        int
		syncUuid  string
		updatedAt string
		catelogId int
	}
	var toolUpdates []toolMeta
	for toolRows.Next() {
		var (
			id      int
			su, ua  string
			catName string
			catId   sql.NullInt64
		)
		if err := toolRows.Scan(&id, &su, &ua, &catName, &catId); err != nil {
			toolRows.Close()
			return err
		}
		cid := int(catId.Int64)
		needsUpdate := false
		if su == "" {
			su = uuid.NewString()
			needsUpdate = true
		}
		if ua == "" {
			ua = now
			needsUpdate = true
		}
		if cid == 0 && catName != "" {
			if mappedId, ok := catNameToId[catName]; ok {
				cid = mappedId
				needsUpdate = true
			}
		}
		if needsUpdate {
			toolUpdates = append(toolUpdates, toolMeta{id: id, syncUuid: su, updatedAt: ua, catelogId: cid})
		}
	}
	toolRows.Close()
	if err := toolRows.Err(); err != nil {
		return err
	}
	for _, u := range toolUpdates {
		if _, err := DB.Exec("UPDATE `nav_table` SET `syncUuid` = ?, `updatedAt` = ?, `catelogId` = ? WHERE `id` = ?", u.syncUuid, u.updatedAt, u.catelogId, u.id); err != nil {
			return err
		}
	}

	// Ensure sync_revision exists in nav_meta
	if _, err := GetOrCreateMeta("sync_revision", func() string { return "1" }); err != nil {
		return err
	}

	// One-time v3.1 default theme alignment: upgrade unmodified v3.0.0 'studio' default to 'classic'
	if flag, err := GetMeta("v3_1_default_classic"); err != nil {
		return err
	} else if flag == "" {
		if _, err := DB.Exec("UPDATE `nav_setting` SET `themePreset` = 'classic' WHERE `themePreset` = 'studio'"); err != nil {
			return err
		}
		return UpsertMeta("v3_1_default_classic", "1")
	}
	return nil
}
