package service

import (
	"database/sql"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/types"
)

func GetSyncState() types.SyncState {
	tools := GetAllTool()
	catelogs := GetAllCatelog()
	return types.SyncState{
		Revision:     CurrentSyncRevision(),
		ToolCount:    len(tools),
		CatelogCount: len(catelogs),
		ServerTime:   NowUTC(),
	}
}

func PullSync(sinceRev int64) types.SyncPullResponse {
	return types.SyncPullResponse{
		Revision:   CurrentSyncRevision(),
		ServerTime: NowUTC(),
		Tools:      GetAllTool(),
		Catelogs:   GetAllCatelog(),
		Tombstones: GetTombstonesSince(sinceRev),
	}
}

func parseTS(raw string) time.Time {
	if raw == "" {
		return time.Time{}
	}
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t
	}
	if t, err := time.Parse(time.RFC3339Nano, raw); err == nil {
		return t
	}
	return time.Time{}
}

func shouldApplyClientChange(policy string, clientUpdatedAt, serverUpdatedAt string, serverRev, baseRev int64) (apply bool, conflicted bool, resolution string) {
	if serverRev <= baseRev {
		return true, false, "client_applied"
	}
	switch strings.ToLower(strings.TrimSpace(policy)) {
	case "server_wins":
		return false, true, "server_kept"
	case "client_wins":
		return true, true, "client_applied"
	case "merge":
		return true, true, "merged"
	default: // newest_wins
		if parseTS(clientUpdatedAt).After(parseTS(serverUpdatedAt)) {
			return true, true, "client_applied"
		}
		return false, true, "server_kept"
	}
}

// PushSync applies client bookmark/folder mutations incrementally with revision tracking & conflict resolution.
func PushSync(req types.SyncPushRequestDto) (types.SyncPushResponse, error) {
	policy := req.ConflictPolicy
	if policy == "" {
		policy = "newest_wins"
	}

	resp := types.SyncPushResponse{
		ServerTime: NowUTC(),
		Conflicts:  make([]types.SyncConflict, 0),
	}

	// 1. First pass: upsert/delete catelogs so parentSyncUuid -> DB id map is ready
	catUuidToId := map[string]int{}
	for _, c := range GetAllCatelog() {
		if c.SyncUuid != "" {
			catUuidToId[c.SyncUuid] = c.Id
		}
	}

	// Pass 1a: Create or update categories (without parent first if parent isn't created yet)
	for _, m := range req.Catelogs {
		su := strings.TrimSpace(m.SyncUuid)
		if su == "" {
			su = uuid.NewString()
		}
		existing, err := GetCatelogBySyncUuid(su)
		if m.Deleted {
			if err == nil {
				apply, conflicted, res := shouldApplyClientChange(policy, m.UpdatedAt, existing.UpdatedAt, existing.Revision, req.BaseRevision)
				if conflicted {
					resp.Conflicts = append(resp.Conflicts, types.SyncConflict{
						EntityType: "catelog",
						SyncUuid:   su,
						Name:       existing.Name,
						Resolution: res,
						Reason:     "both client delete and server update occurred since baseRevision",
					})
				}
				if apply {
					if delErr := DeleteCatelog(existing.Id); delErr == nil {
						delete(catUuidToId, su)
						resp.DeletedCatelogs++
					}
				}
			}
			continue
		}

		if err == sql.ErrNoRows {
			var parentIdPtr *int
			if m.ParentSyncUuid != nil && *m.ParentSyncUuid != "" {
				if pid, ok := catUuidToId[*m.ParentSyncUuid]; ok {
					p := pid
					parentIdPtr = &p
				}
			}
			newId, addErr := AddCatelog(types.AddCatelogDto{
				Name:     m.Name,
				ParentId: parentIdPtr,
				Sort:     m.Sort,
				Hide:     m.Hide,
				SyncUuid: su,
			})
			if addErr == nil {
				catUuidToId[su] = int(newId)
				resp.AppliedCatelogs++
			}
			continue
		}
		if err != nil {
			continue
		}

		apply, conflicted, res := shouldApplyClientChange(policy, m.UpdatedAt, existing.UpdatedAt, existing.Revision, req.BaseRevision)
		if conflicted {
			resp.Conflicts = append(resp.Conflicts, types.SyncConflict{
				EntityType: "catelog",
				SyncUuid:   su,
				Name:       m.Name,
				Resolution: res,
				Reason:     "modified on both browser and server",
			})
		}
		if !apply {
			continue
		}

		var parentIdPtr *int
		if m.ParentSyncUuid != nil && *m.ParentSyncUuid != "" {
			if pid, ok := catUuidToId[*m.ParentSyncUuid]; ok {
				p := pid
				parentIdPtr = &p
			}
		}
		if updErr := UpdateCatelog(types.UpdateCatelogDto{
			Id:       existing.Id,
			Name:     m.Name,
			ParentId: parentIdPtr,
			Sort:     m.Sort,
			Hide:     m.Hide,
			SyncUuid: su,
		}); updErr == nil {
			resp.AppliedCatelogs++
		}
	}

	// Pass 1b: Re-resolve any parentSyncUuid that appeared later in the same batch
	for _, m := range req.Catelogs {
		if m.Deleted || m.ParentSyncUuid == nil || *m.ParentSyncUuid == "" {
			continue
		}
		cid, okChild := catUuidToId[m.SyncUuid]
		pid, okParent := catUuidToId[*m.ParentSyncUuid]
		if okChild && okParent && cid != pid && !wouldCreateCatelogCycle(cid, pid) {
			_, _ = database.DB.Exec("UPDATE `nav_catelog` SET `parentId` = ? WHERE `id` = ?", pid, cid)
		}
	}

	// Refresh category map for tool resolution
	catById := map[int]types.Catelog{}
	for _, c := range GetAllCatelog() {
		catById[c.Id] = c
		if c.SyncUuid != "" {
			catUuidToId[c.SyncUuid] = c.Id
		}
	}

	// 2. Apply tool mutations
	for _, m := range req.Tools {
		su := strings.TrimSpace(m.SyncUuid)
		if su == "" {
			su = uuid.NewString()
		}
		existing, err := GetToolBySyncUuid(su)
		if m.Deleted {
			if err == nil {
				apply, conflicted, res := shouldApplyClientChange(policy, m.UpdatedAt, existing.UpdatedAt, existing.Revision, req.BaseRevision)
				if conflicted {
					resp.Conflicts = append(resp.Conflicts, types.SyncConflict{
						EntityType: "tool",
						SyncUuid:   su,
						Name:       existing.Name,
						Resolution: res,
						Reason:     "both client delete and server update occurred since baseRevision",
					})
				}
				if apply {
					if delErr := DeleteTool(existing.Id); delErr == nil {
						resp.DeletedTools++
					}
				}
			}
			continue
		}

		var catIdPtr *int
		catName := strings.TrimSpace(m.CatelogName)
		if m.CatelogSyncUuid != nil && *m.CatelogSyncUuid != "" {
			if cid, ok := catUuidToId[*m.CatelogSyncUuid]; ok {
				c := cid
				catIdPtr = &c
				if catObj, exists := catById[cid]; exists {
					catName = catObj.Name
				}
			}
		}

		if err == sql.ErrNoRows {
			if _, addErr := AddTool(types.AddToolDto{
				Name:        m.Name,
				Url:         m.Url,
				InternalUrl: m.InternalUrl,
				Logo:        m.Logo,
				Catelog:     catName,
				CatelogId:   catIdPtr,
				Tags:        m.Tags,
				Desc:        m.Desc,
				Sort:        m.Sort,
				Hide:        m.Hide,
				ShortCode:   m.ShortCode,
				OpenMode:    m.OpenMode,
				SyncUuid:    su,
			}); addErr == nil {
				resp.AppliedTools++
			}
			continue
		}
		if err != nil {
			continue
		}

		apply, conflicted, res := shouldApplyClientChange(policy, m.UpdatedAt, existing.UpdatedAt, existing.Revision, req.BaseRevision)
		if conflicted {
			resp.Conflicts = append(resp.Conflicts, types.SyncConflict{
				EntityType: "tool",
				SyncUuid:   su,
				Name:       m.Name,
				Resolution: res,
				Reason:     "modified on both browser and server",
			})
		}
		if !apply {
			continue
		}

		mergedTags := m.Tags
		if m.Tags == nil {
			mergedTags = existing.Tags
		}
		if res == "merged" {
			mergedTags = normalizeTags(append(append([]string{}, existing.Tags...), m.Tags...))
		}
		logo := m.Logo
		if logo == "" {
			logo = existing.Logo
		}
		internalUrl := m.InternalUrl
		if internalUrl == "" {
			internalUrl = existing.InternalUrl
		}
		desc := m.Desc
		if desc == "" {
			desc = existing.Desc
		}
		shortCode := m.ShortCode
		if shortCode == "" {
			shortCode = existing.ShortCode
		}
		openMode := m.OpenMode
		if openMode == "" {
			openMode = existing.OpenMode
		}

		if updErr := UpdateTool(types.UpdateToolDto{
			Id:          existing.Id,
			Name:        m.Name,
			Url:         m.Url,
			InternalUrl: internalUrl,
			Logo:        logo,
			Catelog:     catName,
			CatelogId:   catIdPtr,
			Tags:        mergedTags,
			Desc:        desc,
			Sort:        m.Sort,
			Hide:        m.Hide,
			ShortCode:   shortCode,
			OpenMode:    openMode,
			SyncUuid:    su,
		}); updErr == nil {
			resp.AppliedTools++
		}
	}

	resp.Revision = CurrentSyncRevision()
	resp.ServerTime = NowUTC()
	return resp, nil
}
