package service

import (
	"database/sql"
	"fmt"
	"strings"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

func ImportTools(data []types.Tool) error {
	tx, err := database.DB.Begin()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	catelogSet := make(map[string]struct{})
	stmt, err := tx.Prepare(`
		INSERT OR REPLACE INTO nav_table (id, name, catelog, url, internalUrl, logo, desc, sort, hide)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
	`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	stmtNoId, err := tx.Prepare(`
		INSERT INTO nav_table (name, catelog, url, internalUrl, logo, desc, sort, hide)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?);
	`)
	if err != nil {
		return err
	}
	defer stmtNoId.Close()

	for _, v := range data {
		if v.Catelog != "" {
			catelogSet[v.Catelog] = struct{}{}
		}
		if v.Id > 0 {
			if _, err = stmt.Exec(v.Id, v.Name, v.Catelog, v.Url, v.InternalUrl, v.Logo, v.Desc, v.Sort, v.Hide); err != nil {
				return err
			}
		} else {
			if _, err = stmtNoId.Exec(v.Name, v.Catelog, v.Url, v.InternalUrl, v.Logo, v.Desc, v.Sort, v.Hide); err != nil {
				return err
			}
		}
	}

	if err = tx.Commit(); err != nil {
		return err
	}

	for cat := range catelogSet {
		_, _ = AddCatelog(types.AddCatelogDto{Name: cat})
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
	res, err := database.DB.Exec(
		`UPDATE nav_table SET name = ?, url = ?, internalUrl = ?, logo = ?, catelog = ?, desc = ?, sort = ?, hide = ? WHERE id = ?`,
		data.Name, data.Url, data.InternalUrl, data.Logo, data.Catelog, data.Desc, data.Sort, data.Hide, data.Id,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	if data.Catelog != "" {
		_, _ = AddCatelog(types.AddCatelogDto{Name: data.Catelog})
	}
	if strings.HasPrefix(data.Logo, "http://") || strings.HasPrefix(data.Logo, "https://") {
		UpdateImgAsync(data.Logo)
	}
	return nil
}

func AddTool(data types.AddToolDto) (int64, error) {
	if strings.TrimSpace(data.Name) == "" || strings.TrimSpace(data.Url) == "" {
		return 0, fmt.Errorf("工具名称和 URL 不能为空")
	}
	tx, err := database.DB.Begin()
	if err != nil {
		return 0, err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	res, err := tx.Exec(
		`INSERT INTO nav_table (name, url, internalUrl, logo, catelog, desc, sort, hide) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		data.Name, data.Url, data.InternalUrl, data.Logo, data.Catelog, data.Desc, data.Sort, data.Hide,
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

	if data.Catelog != "" {
		_, _ = AddCatelog(types.AddCatelogDto{Name: data.Catelog})
	}

	logger.LogInfo("新增工具: %s (id=%d)", data.Name, id)

	// Strictly async so HTTP request never hits WriteTimeout
	if strings.HasPrefix(data.Logo, "http://") || strings.HasPrefix(data.Logo, "https://") {
		UpdateImgAsync(data.Logo)
	}
	return id, nil
}

// DeleteTool deletes a tool and cleans up orphaned cached logo in nav_img.
func DeleteTool(id int) error {
	// Fetch logo BEFORE deleting the tool row (fixes legacy cache leak bug)
	logo := GetToolLogoUrlById(id)

	res, err := database.DB.Exec(`DELETE FROM nav_table WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}

	if logo != "" {
		var stillUsed int
		if err := database.DB.QueryRow(`SELECT COUNT(*) FROM nav_table WHERE logo = ?`, logo).Scan(&stillUsed); err == nil && stillUsed == 0 {
			DeleteImgFromDB(logo)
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
		desc        sql.NullString
		sort        sql.NullInt64
		hide        sql.NullBool
	)
	err := scanner.Scan(&t.Id, &t.Name, &t.Url, &internalUrl, &logo, &catelog, &desc, &sort, &hide)
	if err != nil {
		return t, err
	}
	t.InternalUrl = internalUrl.String
	t.Logo = logo.String
	t.Catelog = catelog.String
	t.Desc = desc.String
	if sort.Valid {
		t.Sort = int(sort.Int64)
	}
	if hide.Valid {
		t.Hide = hide.Bool
	}
	return t, nil
}

func GetAllTool() []types.Tool {
	results := make([]types.Tool, 0)
	rows, err := database.DB.Query(`
		SELECT id, name, url, internalUrl, logo, catelog, desc, sort, hide
		FROM nav_table
		ORDER BY sort ASC, id ASC;
	`)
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
	row := database.DB.QueryRow(`
		SELECT id, name, url, internalUrl, logo, catelog, desc, sort, hide
		FROM nav_table
		WHERE id = ?;
	`, id)
	return scanTool(row)
}

func SearchTools(query, catelog string, includeHidden bool) []types.Tool {
	all := GetAllTool()
	if !includeHidden {
		all = filterVisibleTools(all)
	}
	q := strings.ToLower(strings.TrimSpace(query))
	cat := strings.TrimSpace(catelog)
	out := make([]types.Tool, 0, len(all))
	for _, t := range all {
		if cat != "" && t.Catelog != cat {
			continue
		}
		if q != "" {
			hay := strings.ToLower(t.Name + " " + t.Url + " " + t.InternalUrl + " " + t.Desc + " " + t.Catelog)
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
	for _, c := range cates {
		if c.Hide {
			hideCates[c.Name] = struct{}{}
		}
	}
	out := make([]types.Tool, 0, len(tools))
	for _, t := range tools {
		if _, hidden := hideCates[t.Catelog]; !t.Hide && !hidden {
			out = append(out, t)
		}
	}
	return out
}

func GetToolLogoUrlById(id int) string {
	var logo sql.NullString
	if err := database.DB.QueryRow(`SELECT logo FROM nav_table WHERE id = ?`, id).Scan(&logo); err != nil {
		return ""
	}
	return logo.String
}

func UpdateToolIcon(id int64, logo string) {
	if logo == "" {
		return
	}
	if _, err := database.DB.Exec(`UPDATE nav_table SET logo = ? WHERE id = ?`, logo, id); err != nil {
		logger.LogError("更新工具图标失败 (id=%d): %v", id, err)
		return
	}
	UpdateImgAsync(logo)
}

func UpdateToolsSort(updates []types.UpdateToolsSortDto) error {
	tx, err := database.DB.Begin()
	if err != nil {
		return err
	}
	stmt, err := tx.Prepare(`UPDATE nav_table SET sort = ? WHERE id = ?`)
	if err != nil {
		_ = tx.Rollback()
		return err
	}
	defer stmt.Close()

	for _, update := range updates {
		if _, err = stmt.Exec(update.Sort, update.Id); err != nil {
			_ = tx.Rollback()
			return err
		}
	}
	return tx.Commit()
}
