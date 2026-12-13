package service

import (
	"strconv"
	"sync"
	"time"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/types"
)

var syncRevMu sync.Mutex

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

func NextSyncRevision() int64 {
	syncRevMu.Lock()
	defer syncRevMu.Unlock()
	next := CurrentSyncRevision() + 1
	_ = database.UpsertMeta("sync_revision", strconv.FormatInt(next, 10))
	return next
}

func RecordTombstone(entityType, syncUuid string, revision int64) {
	if syncUuid == "" {
		return
	}
	_, _ = database.DB.Exec(
		"INSERT INTO `nav_sync_tombstone` (`entityType`, `syncUuid`, `deletedAt`, `revision`) VALUES (?, ?, ?, ?)",
		entityType, syncUuid, NowUTC(), revision,
	)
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
