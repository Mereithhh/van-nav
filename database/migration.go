package database

import "fmt"

// runIdempotentMigrations safely cleans up any leftover temporary table from legacy migrations (#75)
// and normalizes NULL sort/hide columns (#104) so scans never fail.
func runIdempotentMigrations() error {
	stmts := []string{
		`DROP TABLE IF EXISTS nav_catelog_new;`,
		`UPDATE nav_catelog SET sort = 0 WHERE sort IS NULL;`,
		`UPDATE nav_catelog SET hide = 0 WHERE hide IS NULL;`,
		`UPDATE nav_table SET sort = 0 WHERE sort IS NULL;`,
		`UPDATE nav_table SET hide = 0 WHERE hide IS NULL;`,
		`UPDATE nav_table SET internalUrl = '' WHERE internalUrl IS NULL;`,
		`CREATE INDEX IF NOT EXISTS idx_nav_img_url ON nav_img(url);`,
		`CREATE INDEX IF NOT EXISTS idx_nav_table_catelog ON nav_table(catelog);`,
	}
	for _, s := range stmts {
		if _, err := DB.Exec(s); err != nil {
			return fmt.Errorf("migration failed (%s): %w", s, err)
		}
	}
	return nil
}
