package types

type ResUserDto struct {
	Name string `json:"name"`
}

type UpdateUserDto struct {
	Id       int64  `json:"id"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

type LoginDto struct {
	Name     string `json:"name"`
	Password string `json:"password"`
}

type AddTokenDto struct {
	Name string `json:"name"`
}

type UpdateCatelogDto struct {
	Id       int    `json:"id"`
	Name     string `json:"name"`
	ParentId *int   `json:"parentId"`
	Sort     int    `json:"sort"`
	Hide     bool   `json:"hide"`
	SyncUuid string `json:"syncUuid"`
}

type AddCatelogDto struct {
	Name     string `json:"name"`
	ParentId *int   `json:"parentId"`
	Sort     int    `json:"sort"`
	Hide     bool   `json:"hide"`
	SyncUuid string `json:"syncUuid"`
}

type UpdateToolDto struct {
	Id          int      `json:"id"`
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
	SyncUuid    string   `json:"syncUuid"`
}

type AddToolDto struct {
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
	SyncUuid    string   `json:"syncUuid"`
}

type UpdateToolsSortDto struct {
	Id   int `json:"id"`
	Sort int `json:"sort"`
}

type CheckLinksRequestDto struct {
	Catelog        string `json:"catelog"`
	ToolIds        []int  `json:"toolIds"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
}

type RefreshLogosRequestDto struct {
	ToolIds     []int `json:"toolIds"`
	OnlyMissing bool  `json:"onlyMissing"`
}

type BookmarkImportRequestDto struct {
	Html         string `json:"html"`
	RootCatelog  string `json:"rootCatelog"`
	FlattenDepth int    `json:"flattenDepth"`
	DedupeByUrl  bool   `json:"dedupeByUrl"`
	HideImported bool   `json:"hideImported"`
}

type SyncCatelogMutationDto struct {
	SyncUuid       string  `json:"syncUuid"`
	Name           string  `json:"name"`
	ParentSyncUuid *string `json:"parentSyncUuid"`
	Sort           int     `json:"sort"`
	Hide           bool    `json:"hide"`
	UpdatedAt      string  `json:"updatedAt"`
	Deleted        bool    `json:"deleted"`
}

type SyncToolMutationDto struct {
	SyncUuid        string   `json:"syncUuid"`
	Name            string   `json:"name"`
	Url             string   `json:"url"`
	InternalUrl     string   `json:"internalUrl"`
	Logo            string   `json:"logo"`
	CatelogSyncUuid *string  `json:"catelogSyncUuid"`
	CatelogName     string   `json:"catelogName"`
	Tags            []string `json:"tags"`
	Desc            string   `json:"desc"`
	Sort            int      `json:"sort"`
	Hide            bool     `json:"hide"`
	ShortCode       string   `json:"shortCode"`
	OpenMode        string   `json:"openMode"`
	UpdatedAt       string   `json:"updatedAt"`
	Deleted         bool     `json:"deleted"`
}

type SyncPushRequestDto struct {
	ClientId       string                   `json:"clientId"`
	BaseRevision   int64                    `json:"baseRevision"`
	ConflictPolicy string                   `json:"conflictPolicy"`
	Catelogs       []SyncCatelogMutationDto `json:"catelogs"`
	Tools          []SyncToolMutationDto    `json:"tools"`
}
