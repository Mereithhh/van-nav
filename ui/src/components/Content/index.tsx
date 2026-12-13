import "./index.css";
import CardV2 from "../CardV2";
import SearchBar from "../SearchBar";
import { Loading } from "../Loading";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Form, Input, InputNumber, Modal, Select, Switch, message } from "antd";
import { FetchList, fetchUpdateTool } from "../../utils/api";
import TagSelector from "../TagSelector";
import pinyin from "pinyin-match";
import GithubLink from "../GithubLink";
import DarkSwitch from "../DarkSwitch";
import { isLogin } from "../../utils/check";
import { generateSearchEngineCard, loadEnabledSearchEngines, SearchEngineItem } from "../../utils/serachEngine";
import {
  getJumpTarget,
  getNetworkMode,
  NetworkMode,
  setNetworkMode,
  toggleJumpTarget,
} from "../../utils/setting";

const mutiSearch = (s?: string, t?: string) => {
  if (!s || !t) return false;
  const source = String(s).toLowerCase();
  const target = String(t).toLowerCase();
  const rawInclude = source.includes(target);
  const pinYinInclude = Boolean(pinyin.match(source, target));
  return rawInclude || pinYinInclude;
};

const Content = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<any>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [currTag, setCurrTag] = useState("全部工具");
  const [searchString, setSearchString] = useState("");
  const [val, setVal] = useState("");
  const [networkMode, setNetworkModeState] = useState<NetworkMode>(() => getNetworkMode());
  const [editingTool, setEditingTool] = useState<any>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [searchEngines, setSearchEngines] = useState<SearchEngineItem[]>([]);
  const [editForm] = Form.useForm();

  const filteredDataRef = useRef<any>([]);
  const loggedIn = isLogin();

  const showGithub = useMemo(() => {
    return data?.setting?.hideGithub !== true;
  }, [data]);

  const hasInternalUrls = useMemo(() => {
    return Boolean(data?.tools?.some((item: any) => Boolean(item?.internalUrl)));
  }, [data]);

  const enableSearchEngine = useMemo(() => {
    return data?.setting?.enableSearchEngine !== false;
  }, [data]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const r = await FetchList();
      if (r?.authRequired) {
        navigate("/login");
        return;
      }
      setData(r);
      const tagInLocalStorage = window.localStorage.getItem("tag");
      if (tagInLocalStorage && tagInLocalStorage !== "") {
        if (r?.catelogs && r.catelogs.includes(tagInLocalStorage)) {
          setCurrTag(tagInLocalStorage);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadData();
    loadEnabledSearchEngines().then(setSearchEngines).catch(() => {});
  }, [loadData]);

  // Apply document title, favicon, and custom CSS (#59/#76)
  useEffect(() => {
    const title = data?.setting?.title || "Van Nav";
    document.title = title;

    const faviconHref = data?.setting?.favicon || "/favicon.ico";
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = faviconHref;

    const styleId = "vannav-custom-css";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    const customCSS = data?.setting?.customCSS || "";
    if (customCSS.trim()) {
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = customCSS;
    } else if (styleEl) {
      styleEl.remove();
    }
  }, [data?.setting]);

  const handleSetCurrTag = (tag: string) => {
    setCurrTag(tag);
    if (tag !== "管理后台") {
      window.localStorage.setItem("tag", tag);
    }
    resetSearch(true);
  };

  const resetSearch = useCallback((notSetTag?: boolean) => {
    setVal("");
    setSearchString("");
    const tagInLocalStorage = window.localStorage.getItem("tag");
    if (
      !notSetTag &&
      tagInLocalStorage &&
      tagInLocalStorage !== "" &&
      tagInLocalStorage !== "管理后台"
    ) {
      setCurrTag(tagInLocalStorage);
    }
  }, []);

  const handleSetSearch = (text: string) => {
    if (text && text !== "") {
      setCurrTag("全部工具");
      setSearchString(text.trim());
    } else {
      resetSearch();
    }
  };

  const toggleNetworkMode = () => {
    const next: NetworkMode = networkMode === "external" ? "internal" : "external";
    setNetworkMode(next);
    setNetworkModeState(next);
  };

  const resolveCardUrl = useCallback(
    (item: any): string => {
      if (networkMode === "internal" && item?.internalUrl) {
        return item.internalUrl;
      }
      return item?.url || "";
    },
    [networkMode]
  );

  const filteredData = useMemo(() => {
    const searchCards = enableSearchEngine
      ? generateSearchEngineCard(searchString, searchEngines.length ? searchEngines : undefined)
      : [];
    if (data.tools) {
      const localResult = data.tools
        .filter((item: any) => {
          if (currTag === "全部工具") {
            return true;
          }
          return item.catelog === currTag;
        })
        .filter((item: any) => {
          if (searchString === "") {
            return true;
          }
          return (
            mutiSearch(item.name, searchString) ||
            mutiSearch(item.desc, searchString) ||
            mutiSearch(item.url, searchString) ||
            mutiSearch(item.internalUrl, searchString)
          );
        });
      return [...localResult, ...searchCards];
    }
    return searchCards;
  }, [data, currTag, searchString, enableSearchEngine]);

  useEffect(() => {
    filteredDataRef.current = filteredData;
  }, [filteredData]);

  useEffect(() => {
    if (searchString.trim() === "" || editingTool) {
      return;
    }
    const onKeyEnter = (ev: KeyboardEvent) => {
      const cards = filteredDataRef.current;
      const targetAttr = getJumpTarget() === "blank" ? "_blank" : "_self";

      if (ev.key === "Enter" && !ev.isComposing) {
        if (cards && cards.length) {
          const targetUrl = resolveCardUrl(cards[0]);
          if (targetUrl && targetUrl !== "toggleJumpTarget") {
            window.open(targetUrl, targetAttr);
            resetSearch();
          }
        }
      }
      if (ev.ctrlKey || ev.metaKey) {
        const num = Number(ev.key);
        if (isNaN(num) || num < 1 || num > 9) return;
        ev.preventDefault();
        const idx = num - 1;
        if (idx >= 0 && idx < cards.length) {
          const targetUrl = resolveCardUrl(cards[idx]);
          if (targetUrl && targetUrl !== "toggleJumpTarget") {
            window.open(targetUrl, targetAttr);
            resetSearch();
          }
        }
      }
    };
    document.addEventListener("keydown", onKeyEnter);
    return () => {
      document.removeEventListener("keydown", onKeyEnter);
    };
  }, [searchString, editingTool, resolveCardUrl, resetSearch]);

  const openQuickEdit = useCallback(
    (item: any) => {
      setEditingTool(item);
      editForm.setFieldsValue({
        id: item.id,
        name: item.name,
        url: item.url,
        internalUrl: item.internalUrl || "",
        logo: item.logo || "",
        catelog: item.catelog,
        desc: item.desc || "",
        sort: item.sort ?? 0,
        hide: Boolean(item.hide),
      });
    },
    [editForm]
  );

  const handleSaveQuickEdit = async () => {
    try {
      const values = await editForm.validateFields();
      setSavingEdit(true);
      await fetchUpdateTool(values);
      message.success("已更新");
      setEditingTool(null);
      loadData();
    } catch (err: any) {
      if (!err?.errorFields) {
        message.error("更新失败");
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const renderCardsV2 = useCallback(() => {
    return filteredData.map((item: any, index: number) => {
      const activeUrl = resolveCardUrl(item);
      const isInternalActive = networkMode === "internal" && Boolean(item?.internalUrl);
      return (
        <CardV2
          title={item.name}
          url={activeUrl}
          des={item.desc}
          logo={item.logo}
          key={item.id}
          catelog={item.catelog}
          index={index}
          isSearching={searchString.trim() !== ""}
          isVirtual={Boolean(item.isVirtual)}
          isInternalActive={isInternalActive}
          noImageMode={Boolean(data?.siteConfig?.noImageMode)}
          compactMode={Boolean(data?.siteConfig?.compactMode)}
          canEdit={loggedIn && !item.isVirtual}
          onQuickEdit={() => openQuickEdit(item)}
          onClick={() => {
            resetSearch();
            if (item.url === "toggleJumpTarget") {
              toggleJumpTarget();
              loadData();
            }
          }}
        />
      );
    });
  }, [filteredData, searchString, networkMode, loggedIn, resolveCardUrl, openQuickEdit, resetSearch, loadData]);

  const editableCatelogs = useMemo(() => {
    return (data?.catelogs || [])
      .filter((c: string) => c && c !== "全部工具" && c !== "管理后台" && c !== "偏好设置")
      .map((c: string) => ({ label: c, value: c }));
  }, [data?.catelogs]);

  return (
    <>
      {data?.setting?.customHeader && (
        <div className="custom-banner">{data.setting.customHeader}</div>
      )}
      <div className="topbar">
        <div className="content">
          <SearchBar
            searchString={val}
            disabled={Boolean(editingTool)}
            setSearchText={(t) => {
              setVal(t);
              handleSetSearch(t);
            }}
          />
          {hasInternalUrls && (
            <div className="network-toggle-bar span-3">
              <button
                type="button"
                className={`network-toggle-btn ${networkMode === "internal" ? "active" : ""}`}
                onClick={toggleNetworkMode}
                title="在工具的外网地址与内网地址之间切换"
              >
                <span>{networkMode === "internal" ? "🏠 内网模式 (LAN)" : "🌐 外网模式 (WAN)"}</span>
              </button>
            </div>
          )}
          <TagSelector
            tags={data?.catelogs ?? ["全部工具"]}
            currTag={currTag}
            onTagChange={handleSetCurrTag}
          />
        </div>
      </div>
      <div className="content-wraper">
        <div className="content cards">
          {loading ? <Loading /> : renderCardsV2()}
        </div>
        {data?.setting?.customFooter && (
          <div className="custom-footer">{data.setting.customFooter}</div>
        )}
      </div>
      {data?.setting?.govRecord && (
        <div className="record-wraper">
          <a href="https://beian.miit.gov.cn" target="_blank" rel="noreferrer">
            {data.setting.govRecord}
          </a>
        </div>
      )}
      {showGithub && <GithubLink />}
      <DarkSwitch
        showGithub={showGithub}
        defaultTheme={data?.setting?.defaultTheme}
        hideThemeSwitch={Boolean(data?.setting?.hideThemeSwitch)}
        disableTimeBasedTheme={Boolean(data?.setting?.disableTimeBasedTheme)}
      />

      <Modal
        open={Boolean(editingTool)}
        title={`快捷编辑 - ${editingTool?.name || ""}`}
        confirmLoading={savingEdit}
        onCancel={() => setEditingTool(null)}
        onOk={handleSaveQuickEdit}
        destroyOnClose
      >
        <Form form={editForm} labelCol={{ span: 5 }}>
          <Form.Item name="id" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: "请输入名称" }]}>
            <Input />
          </Form.Item>
          <Form.Item name="url" label="外网网址" rules={[{ required: true, message: "请输入网址" }]}>
            <Input />
          </Form.Item>
          <Form.Item name="internalUrl" label="内网网址">
            <Input placeholder="可选，内网模式优先使用" />
          </Form.Item>
          <Form.Item name="logo" label="Logo">
            <Input placeholder="图片 URL 或留空自动获取" />
          </Form.Item>
          <Form.Item name="catelog" label="分类" rules={[{ required: true, message: "请选择分类" }]}>
            <Select options={editableCatelogs} />
          </Form.Item>
          <Form.Item name="desc" label="描述">
            <Input />
          </Form.Item>
          <Form.Item name="sort" label="排序">
            <InputNumber style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="hide" label="隐藏" valuePropName="checked">
            <Switch checkedChildren="开" unCheckedChildren="关" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export default Content;
