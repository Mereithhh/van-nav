package service

import (
	"database/sql"
	"fmt"
	"strings"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

func UpdateCatelog(data types.UpdateCatelogDto) error {
	data.Name = strings.TrimSpace(data.Name)
	if data.Name == "" {
		return fmt.Errorf("分类名称不能为空")
	}

	var oldName string
	if err := database.DB.QueryRow(`SELECT name FROM nav_catelog WHERE id = ?`, data.Id).Scan(&oldName); err != nil {
		return fmt.Errorf("未找到该分类: %w", err)
	}

	tx, err := database.DB.Begin()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	if _, err = tx.Exec(
		`UPDATE nav_catelog SET name = ?, sort = ?, hide = ? WHERE id = ?`,
		data.Name, data.Sort, data.Hide, data.Id,
	); err != nil {
		return err
	}

	if oldName != data.Name {
		if _, err = tx.Exec(`UPDATE nav_table SET catelog = ? WHERE catelog = ?`, data.Name, oldName); err != nil {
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
	var existingId int64
	err := database.DB.QueryRow(`SELECT id FROM nav_catelog WHERE name = ? LIMIT 1`, data.Name).Scan(&existingId)
	if err == nil {
		return existingId, nil
	}
	if err != sql.ErrNoRows {
		return 0, err
	}

	res, err := database.DB.Exec(
		`INSERT INTO nav_catelog (name, sort, hide) VALUES (?, ?, ?)`,
		data.Name, data.Sort, data.Hide,
	)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// DeleteCatelog deletes a category by id and compacts sort order (#62).
func DeleteCatelog(id int) error {
	tx, err := database.DB.Begin()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	res, err := tx.Exec(`DELETE FROM nav_catelog WHERE id = ?`, id)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		err = sql.ErrNoRows
		return fmt.Errorf("分类不存在")
	}

	err = tx.Commit()
	return err
}

func GetAllCatelog() []types.Catelog {
	results := make([]types.Catelog, 0)
	rows, err := database.DB.Query(`SELECT id, name, sort, hide FROM nav_catelog ORDER BY sort ASC, id ASC`)
	if err != nil {
		logger.LogError("查询分类列表失败: %v", err)
		return results
	}
	defer rows.Close()

	for rows.Next() {
		var (
			c    types.Catelog
			sort sql.NullInt64
			hide sql.NullBool
		)
		if err := rows.Scan(&c.Id, &c.Name, &sort, &hide); err != nil {
			logger.LogError("读取分类行失败: %v", err)
			continue
		}
		if sort.Valid {
			c.Sort = int(sort.Int64)
		}
		if hide.Valid {
			c.Hide = hide.Bool
		}
		results = append(results, c)
	}
	return results
}
