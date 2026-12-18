package types

// Setting 全局站点设置（默认取第一条记录）
type Setting struct {
	Id                    int    `json:"id"`
	Favicon               string `json:"favicon"`
	Title                 string `json:"title"`
	GovRecord             string `json:"govRecord"`
	Logo192               string `json:"logo192"`
	Logo512               string `json:"logo512"`
	HideAdmin             bool   `json:"hideAdmin"`
	HideGithub            bool   `json:"hideGithub"`
	HideToggleJumpTarget  bool   `json:"hideToggleJumpTarget"`
	JumpTargetBlank       bool   `json:"jumpTargetBlank"`
	HideThemeSwitch       bool   `json:"hideThemeSwitch"`
	DisableTimeBasedTheme bool   `json:"disableTimeBasedTheme"`
	DefaultTheme          string `json:"defaultTheme"`
	EnableSearchEngine    bool   `json:"enableSearchEngine"`
	PrivateMode           bool   `json:"privateMode"`
	CustomCSS             string `json:"customCSS"`
	CustomHeader          string `json:"customHeader"`
	CustomFooter          string `json:"customFooter"`
	FaviconFallback       string `json:"faviconFallback"`
	// v3.0 additions
	AdminPath         string `json:"adminPath"`
	ThemePreset       string `json:"themePreset"`
	GridColumns       int    `json:"gridColumns"`
	IconMode          string `json:"iconMode"`
	EnableShortlink   bool   `json:"enableShortlink"`
	EnableIframeEmbed bool   `json:"enableIframeEmbed"`
	DefaultCatelogId  int    `json:"defaultCatelogId"`
	LayoutWidth       string `json:"layoutWidth"`
}

type Token struct {
	Id       int    `json:"id"`
	Name     string `json:"name"`
	Value    string `json:"value"`
	Disabled int    `json:"disabled"`
}

type User struct {
	Id       int    `json:"id"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

type Img struct {
	Id    int    `json:"id"`
	Url   string `json:"url"`
	Value string `json:"value"`
}

type Tool struct {
	Id          int      `json:"id"`
	SyncUuid    string   `json:"syncUuid"`
	Name        string   `json:"name"`
	Url         string   `json:"url"`
	InternalUrl string   `json:"internalUrl"`
	Logo        string   `json:"logo"`
	Catelog     string   `json:"catelog"`
	CatelogId   *int     `json:"catelogId"`
	Tags        []string `json:"tags"`
	Desc        string   `json:"desc"`
	Sort        int      `json:"sort"`
	Hide        bool     `json:"hide"`
	ShortCode   string   `json:"shortCode"`
	OpenMode    string   `json:"openMode"`
	UpdatedAt   string   `json:"updatedAt"`
	Revision    int64    `json:"revision"`
}

type Catelog struct {
	Id        int    `json:"id"`
	SyncUuid  string `json:"syncUuid"`
	Name      string `json:"name"`
	ParentId  *int   `json:"parentId"`
	Sort      int    `json:"sort"`
	Hide      bool   `json:"hide"`
	UpdatedAt string `json:"updatedAt"`
	Revision  int64  `json:"revision"`
}

type LinkCheckResult struct {
	Id           int    `json:"id"`
	Name         string `json:"name"`
	Url          string `json:"url"`
	Catelog      string `json:"catelog"`
	StatusCode   int    `json:"statusCode"`
	Alive        bool   `json:"alive"`
	LatencyMs    int64  `json:"latencyMs"`
	Error        string `json:"error,omitempty"`
	RedirectHost string `json:"redirectHost,omitempty"`
	Unverified   bool   `json:"unverified,omitempty"`
}

type LinkCheckSummary struct {
	Total      int               `json:"total"`
	Alive      int               `json:"alive"`
	Dead       int               `json:"dead"`
	Unverified int               `json:"unverified"`
	Results    []LinkCheckResult `json:"results"`
}

type EmbedCheckResult struct {
	Url            string `json:"url"`
	Embeddable     bool   `json:"embeddable"`
	Reason         string `json:"reason,omitempty"`
	XFrameOptions  string `json:"xFrameOptions,omitempty"`
	FrameAncestors string `json:"frameAncestors,omitempty"`
}

type SearchEngine struct {
	Id         int    `json:"id"`
	Name       string `json:"name"`
	BaseUrl    string `json:"baseUrl"`
	QueryParam string `json:"queryParam"`
	Logo       string `json:"logo"`
	Sort       int    `json:"sort"`
	Enabled    bool   `json:"enabled"`
}

type SiteConfig struct {
	Id          int  `json:"id"`
	NoImageMode bool `json:"noImageMode"`
	CompactMode bool `json:"compactMode"`
}

type SyncTombstone struct {
	EntityType string `json:"entityType"`
	SyncUuid   string `json:"syncUuid"`
	DeletedAt  string `json:"deletedAt"`
	Revision   int64  `json:"revision"`
}

type SyncState struct {
	Revision     int64  `json:"revision"`
	ToolCount    int    `json:"toolCount"`
	CatelogCount int    `json:"catelogCount"`
	ServerTime   string `json:"serverTime"`
}

type SyncPullResponse struct {
	Revision   int64           `json:"revision"`
	ServerTime string          `json:"serverTime"`
	Tools      []Tool          `json:"tools"`
	Catelogs   []Catelog       `json:"catelogs"`
	Tombstones []SyncTombstone `json:"tombstones"`
}

type SyncConflict struct {
	EntityType string `json:"entityType"`
	SyncUuid   string `json:"syncUuid"`
	Name       string `json:"name"`
	Resolution string `json:"resolution"`
	Reason     string `json:"reason"`
}

type SyncPushResponse struct {
	Revision        int64          `json:"revision"`
	ServerTime      string         `json:"serverTime"`
	AppliedCatelogs int            `json:"appliedCatelogs"`
	AppliedTools    int            `json:"appliedTools"`
	DeletedCatelogs int            `json:"deletedCatelogs"`
	DeletedTools    int            `json:"deletedTools"`
	Conflicts       []SyncConflict `json:"conflicts"`
}

type BookmarkImportResult struct {
	ImportedTools     int `json:"importedTools"`
	SkippedDuplicates int `json:"skippedDuplicates"`
	CreatedCatelogs   int `json:"createdCatelogs"`
	TotalParsed       int `json:"totalParsed"`
}

type RefreshLogosResult struct {
	Total   int `json:"total"`
	Updated int `json:"updated"`
	Skipped int `json:"skipped"`
	Failed  int `json:"failed"`
}

type SiteBackup struct {
	Version       int            `json:"version"`
	ExportedAt    string         `json:"exportedAt"`
	Setting       Setting        `json:"setting"`
	SiteConfig    SiteConfig     `json:"siteConfig"`
	Catelogs      []Catelog      `json:"catelogs"`
	Tools         []Tool         `json:"tools"`
	SearchEngines []SearchEngine `json:"searchEngines"`
	Imgs          []Img          `json:"imgs"`
}

type SiteRestoreResult struct {
	Catelogs      int `json:"catelogs"`
	Tools         int `json:"tools"`
	SearchEngines int `json:"searchEngines"`
	Imgs          int `json:"imgs"`
}
