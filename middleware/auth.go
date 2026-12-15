package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/mereith/nav/database"
	"github.com/mereith/nav/utils"
)

// JWTMiddleware validates either an active API Token or a signed user JWT.
// Accepts both "Authorization: Bearer <token>" and raw "Authorization: <token>".
func JWTMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		rawToken := utils.ExtractToken(c)
		if rawToken == "" {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success":      false,
				"errorMessage": "未登录",
			})
			c.Abort()
			return
		}

		if database.HasApiToken(rawToken) {
			c.Set("username", "apiToken")
			c.Set("uid", 0)
			c.Next()
			return
		}

		token, err := utils.ParseJWT(rawToken)
		if err != nil || !token.Valid {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success":      false,
				"errorMessage": "未登录",
			})
			c.Abort()
			return
		}

		if claims, ok := token.Claims.(jwt.MapClaims); ok {
			c.Set("adminSession", claims["session"] == "admin")
			c.Set("username", claims["name"])
			c.Set("uid", claims["id"])
			c.Next()
		} else {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success":      false,
				"errorMessage": "未登录",
			})
			c.Abort()
		}
	}
}
