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
	Id          int    `json:"id"`
	Name        string `json:"name"`
	Url         string `json:"url"`
	InternalUrl string `json:"internalUrl"`
	Logo        string `json:"logo"`
	Catelog     string `json:"catelog"`
	Desc        string `json:"desc"`
	Sort        int    `json:"sort"`
	Hide        bool   `json:"hide"`
}

type Catelog struct {
	Id   int    `json:"id"`
	Name string `json:"name"`
	Sort int    `json:"sort"`
	Hide bool   `json:"hide"`
}

type LinkCheckResult struct {
	Id         int    `json:"id"`
	Name       string `json:"name"`
	Url        string `json:"url"`
	Catelog    string `json:"catelog"`
	StatusCode int    `json:"statusCode"`
	Alive      bool   `json:"alive"`
	LatencyMs  int64  `json:"latencyMs"`
	Error      string `json:"error,omitempty"`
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
