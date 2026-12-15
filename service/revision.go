package service

import (
	"database/sql"
	"strconv"
	"time"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/types"
)

func NowUTC() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func CurrentSyncRevision() int64 {
	raw, err := database.GetMeta("sync_revision")
	if err != nil || raw == "" {
		return 1
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v < 1 {
		return 1
	}
	return v
}

// The revision row is the first write in every transaction. InnoDB locks it
// across processes until the change and its tombstone are both visible.
func beginRevision() (*sql.Tx, int64, error) {
	tx, err := database.DB.Begin()
	if err != nil {
		return nil, 0, err
	}
	if _, err = tx.Exec("UPDATE `nav_meta` SET `value`=`value`+1 WHERE `key`='sync_revision'"); err != nil {
		tx.Rollback()
		return nil, 0, err
	}
	var rev int64
	if err = tx.QueryRow("SELECT `value` FROM `nav_meta` WHERE `key`='sync_revision'").Scan(&rev); err != nil {
		tx.Rollback()
		return nil, 0, err
	}
	return tx, rev, nil
}

func recordTombstone(tx *sql.Tx, entityType, syncUuid string, revision int64) error {
	if syncUuid == "" {
		return nil
	}
	_, err := tx.Exec("INSERT INTO `nav_sync_tombstone` (`entityType`, `syncUuid`, `deletedAt`, `revision`) VALUES (?, ?, ?, ?)", entityType, syncUuid, NowUTC(), revision)
	return err
}

func GetTombstonesSince(sinceRev int64) []types.SyncTombstone {
	out := make([]types.SyncTombstone, 0)
	rows, err := database.DB.Query(
		"SELECT `entityType`, `syncUuid`, `deletedAt`, `revision` FROM `nav_sync_tombstone` WHERE `revision` > ? ORDER BY `revision` ASC, `id` ASC",
		sinceRev,
	)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var t types.SyncTombstone
		if err := rows.Scan(&t.EntityType, &t.SyncUuid, &t.DeletedAt, &t.Revision); err == nil {
			out = append(out, t)
		}
	}
	return out
}
