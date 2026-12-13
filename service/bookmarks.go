package service

import (
	"fmt"
	"html"
	"strings"

	xhtml "golang.org/x/net/html"

	"github.com/mereith/nav/types"
)

var rootBookmarkNoise = map[string]bool{
	"bookmarks bar":     true,
	"bookmarks toolbar": true,
	"bookmarks menu":    true,
	"other bookmarks":   true,
	"favorites bar":     true,
	"favorites":         true,
	"书签栏":               true,
	"收藏夹栏":              true,
	"其他书签":              true,
	"菜单栏书签":             true,
}

type parsedBookmark struct {
	Name       string
	Url        string
	Logo       string
	Desc       string
	Tags       []string
	FolderPath []string
}

func ParseNetscapeBookmarksHTML(rawHTML string) []parsedBookmark {
	tokenizer := xhtml.NewTokenizer(strings.NewReader(rawHTML))
	var (
		items         []parsedBookmark
		folderStack   []string
		pendingFolder string
		inH3          bool
		inA           bool
		inDD          bool
		h3Buf         strings.Builder
		aBuf          strings.Builder
		ddBuf         strings.Builder
		curHref       string
		curIcon       string
		curTags       []string
	)

	for {
		tt := tokenizer.Next()
		if tt == xhtml.ErrorToken {
			break
		}
		switch tt {
		case xhtml.StartTagToken:
			tok := tokenizer.Token()
			tag := strings.ToLower(tok.Data)
			switch tag {
			case "h3":
				inH3 = true
				h3Buf.Reset()
			case "dl":
				if pendingFolder != "" {
					folderStack = append(folderStack, pendingFolder)
					pendingFolder = ""
				}
			case "a":
				inA = true
				aBuf.Reset()
				curHref, curIcon = "", ""
				curTags = nil
				for _, attr := range tok.Attr {
					k := strings.ToLower(attr.Key)
					switch k {
					case "href":
						curHref = strings.TrimSpace(attr.Val)
					case "icon":
						curIcon = strings.TrimSpace(attr.Val)
					case "tags":
						for _, tg := range strings.Split(attr.Val, ",") {
							tg = strings.TrimSpace(tg)
							if tg != "" {
								curTags = append(curTags, tg)
							}
						}
					}
				}
			case "dd":
				inDD = true
				ddBuf.Reset()
			case "dt":
				// Flush any open <DD> description belonging to the previous bookmark
				if inDD && len(items) > 0 {
					items[len(items)-1].Desc = strings.TrimSpace(ddBuf.String())
					inDD = false
				}
			}
		case xhtml.EndTagToken:
			tok := tokenizer.Token()
			tag := strings.ToLower(tok.Data)
			switch tag {
			case "h3":
				if inH3 {
					pendingFolder = strings.TrimSpace(h3Buf.String())
					inH3 = false
				}
			case "dl":
				if inDD && len(items) > 0 {
					items[len(items)-1].Desc = strings.TrimSpace(ddBuf.String())
					inDD = false
				}
				if len(folderStack) > 0 {
					folderStack = folderStack[:len(folderStack)-1]
				}
				pendingFolder = ""
			case "a":
				if inA {
					inA = false
					if strings.HasPrefix(strings.ToLower(curHref), "http://") || strings.HasPrefix(strings.ToLower(curHref), "https://") {
						name := strings.TrimSpace(aBuf.String())
						if name == "" {
							name = curHref
						}
						cleanPath := make([]string, 0, len(folderStack))
						for idx, seg := range folderStack {
							if idx == 0 && rootBookmarkNoise[strings.ToLower(seg)] {
								continue
							}
							cleanPath = append(cleanPath, seg)
						}
						items = append(items, parsedBookmark{
							Name:       name,
							Url:        curHref,
							Logo:       curIcon,
							Tags:       curTags,
							FolderPath: cleanPath,
						})
					}
				}
			case "dd":
				if inDD && len(items) > 0 {
					items[len(items)-1].Desc = strings.TrimSpace(ddBuf.String())
					inDD = false
				}
			}
		case xhtml.TextToken:
			data := tokenizer.Token().Data
			if inH3 {
				h3Buf.WriteString(data)
			} else if inA {
				aBuf.WriteString(data)
			} else if inDD {
				ddBuf.WriteString(data)
			}
		}
	}

	if inDD && len(items) > 0 && items[len(items)-1].Desc == "" {
		items[len(items)-1].Desc = strings.TrimSpace(ddBuf.String())
	}
	return items
}

func ImportBookmarksHTML(req types.BookmarkImportRequestDto) (types.BookmarkImportResult, error) {
	parsed := ParseNetscapeBookmarksHTML(req.Html)
	result := types.BookmarkImportResult{TotalParsed: len(parsed)}
	if len(parsed) == 0 {
		return result, fmt.Errorf("未在 HTML 中解析到有效的 HTTP/HTTPS 书签")
	}

	existingUrls := map[string]bool{}
	if req.DedupeByUrl {
		for _, t := range GetAllTool() {
			existingUrls[strings.TrimRight(strings.ToLower(strings.TrimSpace(t.Url)), "/")] = true
		}
	}

	rootCat := strings.TrimSpace(req.RootCatelog)
	for _, item := range parsed {
		normUrl := strings.TrimRight(strings.ToLower(strings.TrimSpace(item.Url)), "/")
		if req.DedupeByUrl && existingUrls[normUrl] {
			result.SkippedDuplicates++
			continue
		}

		path := make([]string, 0, len(item.FolderPath)+1)
		if rootCat != "" {
			path = append(path, rootCat)
		}
		path = append(path, item.FolderPath...)
		if req.FlattenDepth > 0 && len(path) > req.FlattenDepth {
			path = path[:req.FlattenDepth]
		}
		if len(path) == 0 {
			path = []string{"书签导入"}
		}

		catId, catName, createdCount, err := EnsureCatelogPath(path, req.HideImported)
		if err != nil {
			return result, err
		}
		result.CreatedCatelogs += createdCount

		cid := catId
		_, err = AddTool(types.AddToolDto{
			Name:      item.Name,
			Url:       item.Url,
			Logo:      item.Logo,
			Catelog:   catName,
			CatelogId: &cid,
			Tags:      item.Tags,
			Desc:      item.Desc,
			Hide:      req.HideImported,
		})
		if err != nil {
			return result, err
		}
		existingUrls[normUrl] = true
		result.ImportedTools++
	}
	return result, nil
}

func ExportBookmarksHTML(title string) string {
	if strings.TrimSpace(title) == "" {
		title = "Van Nav Bookmarks"
	}
	catelogs := GetAllCatelog()
	tools := GetAllTool()

	type node struct {
		cat      types.Catelog
		children []*node
		tools    []types.Tool
	}
	byId := make(map[int]*node, len(catelogs))
	byName := make(map[string]*node, len(catelogs))
	for _, c := range catelogs {
		n := &node{cat: c}
		byId[c.Id] = n
		if _, ok := byName[c.Name]; !ok {
			byName[c.Name] = n
		}
	}

	var uncategorized []types.Tool
	for _, t := range tools {
		if t.CatelogId != nil {
			if n, ok := byId[*t.CatelogId]; ok {
				n.tools = append(n.tools, t)
				continue
			}
		}
		if n, ok := byName[t.Catelog]; ok {
			n.tools = append(n.tools, t)
			continue
		}
		uncategorized = append(uncategorized, t)
	}

	var roots []*node
	for _, c := range catelogs {
		n := byId[c.Id]
		if c.ParentId != nil && *c.ParentId > 0 && *c.ParentId != c.Id {
			if parent, ok := byId[*c.ParentId]; ok {
				parent.children = append(parent.children, n)
				continue
			}
		}
		roots = append(roots, n)
	}

	var b strings.Builder
	b.WriteString("<!DOCTYPE NETSCAPE-Bookmark-file-1>\n")
	b.WriteString("<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n")
	b.WriteString(fmt.Sprintf("<TITLE>%s</TITLE>\n", html.EscapeString(title)))
	b.WriteString(fmt.Sprintf("<H1>%s</H1>\n", html.EscapeString(title)))
	b.WriteString("<DL><p>\n")

	emitTool := func(t types.Tool, indent string) {
		attrs := []string{fmt.Sprintf(`HREF="%s"`, html.EscapeString(t.Url))}
		if t.Logo != "" {
			attrs = append(attrs, fmt.Sprintf(`ICON="%s"`, html.EscapeString(t.Logo)))
		}
		if len(t.Tags) > 0 {
			attrs = append(attrs, fmt.Sprintf(`TAGS="%s"`, html.EscapeString(strings.Join(t.Tags, ","))))
		}
		b.WriteString(fmt.Sprintf("%s<DT><A %s>%s</A>\n", indent, strings.Join(attrs, " "), html.EscapeString(t.Name)))
		if t.Desc != "" {
			b.WriteString(fmt.Sprintf("%s<DD>%s\n", indent, html.EscapeString(t.Desc)))
		}
	}

	var emitNodes func(list []*node, depth int)
	emitNodes = func(list []*node, depth int) {
		indent := strings.Repeat("    ", depth)
		for _, n := range list {
			b.WriteString(fmt.Sprintf("%s<DT><H3>%s</H3>\n", indent, html.EscapeString(n.cat.Name)))
			b.WriteString(fmt.Sprintf("%s<DL><p>\n", indent))
			for _, t := range n.tools {
				emitTool(t, indent+"    ")
			}
			if len(n.children) > 0 {
				emitNodes(n.children, depth+1)
			}
			b.WriteString(fmt.Sprintf("%s</DL><p>\n", indent))
		}
	}

	emitNodes(roots, 1)
	for _, t := range uncategorized {
		emitTool(t, "    ")
	}
	b.WriteString("</DL><p>\n")
	return b.String()
}
