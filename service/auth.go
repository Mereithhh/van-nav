package service

import (
	"database/sql"
	"fmt"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/logger"
	"github.com/mereith/nav/types"
)

func GetApiTokens() []types.Token {
	results := make([]types.Token, 0)
	rows, err := database.DB.Query("SELECT `id`, `name`, `value`, `disabled` FROM `nav_api_token` WHERE `disabled` = 0 ORDER BY `id` DESC")
	if err != nil {
		logger.LogError("查询 API Token 失败: %v", err)
		return results
	}
	defer rows.Close()

	for rows.Next() {
		var token types.Token
		if err := rows.Scan(&token.Id, &token.Name, &token.Value, &token.Disabled); err != nil {
			logger.LogError("读取 API Token 行失败: %v", err)
			continue
		}
		results = append(results, token)
	}
	return results
}

func GetUser(name string) types.User {
	var user types.User
	err := database.DB.QueryRow("SELECT `id`, `name`, `password` FROM `nav_user` WHERE `name` = ? LIMIT 1", name).
		Scan(&user.Id, &user.Name, &user.Password)
	if err != nil && err != sql.ErrNoRows {
		logger.LogError("查询用户失败: %v", err)
	}
	return user
}

func GetFirstUser() types.User {
	var user types.User
	err := database.DB.QueryRow("SELECT `id`, `name`, `password` FROM `nav_user` ORDER BY `id` ASC LIMIT 1").
		Scan(&user.Id, &user.Name, &user.Password)
	if err != nil && err != sql.ErrNoRows {
		logger.LogError("查询默认用户失败: %v", err)
	}
	return user
}

func AddApiTokenInDB(data types.Token) error {
	_, err := database.DB.Exec(
		"INSERT INTO `nav_api_token` (`id`, `name`, `value`, `disabled`) VALUES (?, ?, ?, ?)",
		data.Id, data.Name, data.Value, data.Disabled,
	)
	return err
}

func DeleteApiToken(id string) error {
	_, err := database.DB.Exec("UPDATE `nav_api_token` SET `disabled` = 1 WHERE `id` = ?", id)
	return err
}

func UpdateUser(data types.UpdateUserDto) error {
	if data.Name == "" || data.Password == "" {
		return fmt.Errorf("用户名和密码不能为空")
	}
	if data.Id > 0 {
		res, err := database.DB.Exec("UPDATE `nav_user` SET `name` = ?, `password` = ? WHERE `id` = ?", data.Name, data.Password, data.Id)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			return nil
		}
	}
	var firstId int64
	if err := database.DB.QueryRow("SELECT `id` FROM `nav_user` ORDER BY `id` ASC LIMIT 1").Scan(&firstId); err != nil {
		return err
	}
	_, err := database.DB.Exec("UPDATE `nav_user` SET `name` = ?, `password` = ? WHERE `id` = ?", data.Name, data.Password, firstId)
	return err
}
