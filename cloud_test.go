package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/mereith/nav/database"
	"github.com/mereith/nav/service"
	"github.com/mereith/nav/types"
	"github.com/mereith/nav/utils"
)

func TestCloudBootstrap(t *testing.T) {
	const initial = "initial-test-pass"
	for _, cfg := range []database.Config{
		{Cloud: "render", DSN: ":memory:"},
		{Cloud: "render", DSN: ":memory:", InitialAdminPassword: "admin"},
		{Cloud: "cloudflare", DSN: ":memory:", InitialAdminPassword: initial},
		{Cloud: "vercel", Driver: "mysql", InitialAdminPassword: initial},
	} {
		if database.InitDBWithConfig(cfg) == nil {
			t.Fatal("unsafe cloud configuration accepted")
		}
	}
	cfg := database.Config{Cloud: "render", DSN: filepath.Join(t.TempDir(), "nav.db"), InitialAdminPassword: initial}
	for _, password := range []string{initial, "different-test-pass"} {
		cfg.InitialAdminPassword = password
		if err := database.InitDBWithConfig(cfg); err != nil {
			t.Fatal(err)
		}
		if ok, _ := utils.VerifyPassword(service.GetUser("admin").Password, initial); !ok {
			t.Fatal("wrong initial password or reset on restart")
		}
		database.DB.Close()
	}
	if err := database.InitDBWithPath(":memory:"); err != nil {
		t.Fatal(err)
	}
	defer database.DB.Close()
	rev := service.CurrentSyncRevision()
	if service.DeleteTool(9999) == nil || service.CurrentSyncRevision() != rev {
		t.Fatal("failed deletion advanced revision")
	}
}

// The CI service is a disposable, empty MySQL database. Run separate Go
// processes so process-local locks or connection pools cannot mask races.
func TestCloudMySQL(t *testing.T) {
	dsn := os.Getenv("VAN_NAV_TEST_MYSQL_DSN")
	if dsn == "" {
		t.Skip("no disposable MySQL test database")
	}
	cfg := database.Config{Cloud: "vercel", Driver: "mysql", DSN: dsn, InitialAdminPassword: "cloud-test-password"}
	if child := os.Getenv("VAN_NAV_TEST_CHILD"); child != "" {
		if err := database.InitDBWithConfig(cfg); err != nil {
			t.Fatal(err)
		}
		defer database.DB.Close()
		if ok, _ := utils.VerifyPassword(service.GetUser("admin").Password, cfg.InitialAdminPassword); !ok {
			t.Fatal("bad initial password")
		}
		if _, err := service.AddCatelog(types.AddCatelogDto{Name: "shared"}); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 4; i++ {
			if _, err := service.AddTool(types.AddToolDto{Name: fmt.Sprintf("tool %s %d", child, i), Url: "https://example.org", Catelog: "shared"}); err != nil {
				t.Fatal(err)
			}
		}
		return
	}
	results := make(chan error, 3)
	for i := 0; i < 3; i++ {
		go func() {
			cmd := exec.Command(os.Args[0], "-test.run=^TestCloudMySQL$")
			cmd.Env = append(os.Environ(), fmt.Sprintf("VAN_NAV_TEST_CHILD=%d", i))
			out, err := cmd.CombinedOutput()
			if err != nil {
				err = fmt.Errorf("%w: %s", err, out)
			}
			results <- err
		}()
	}
	for i := 0; i < 3; i++ {
		if err := <-results; err != nil {
			t.Error(err)
		}
	}
	if t.Failed() {
		return
	}
	if err := database.InitDBWithConfig(cfg); err != nil {
		t.Fatal(err)
	}
	defer database.DB.Close()
	var users int
	if err := database.DB.QueryRow("SELECT COUNT(*) FROM nav_user").Scan(&users); err != nil || users != 1 {
		t.Fatalf("users %d: %v", users, err)
	}
	tools := service.GetAllTool()
	revisions := map[int64]bool{}
	for _, item := range tools {
		revisions[item.Revision] = true
	}
	if len(service.GetAllCatelog()) != 1 || len(revisions) != 12 || service.CurrentSyncRevision() != 14 {
		t.Fatalf("unexpected state %+v, distinct revisions %d", service.GetSyncState(), len(revisions))
	}
	if err := service.DeleteTool(tools[0].Id); err != nil || len(service.GetTombstonesSince(14)) != 1 {
		t.Fatalf("missing deletion: %v", err)
	}
}
