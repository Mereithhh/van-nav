import { useEffect, useState } from 'react';
import { FolderPlus, Upload, X } from 'lucide-react';
import {
  buildCatelogTree,
  flattenCatelogTree,
  type AddToolInput,
  type Catelog,
  type OpenMode,
  type Tool,
} from '@van-nav/contracts';
import { Button, Field, Input, Modal, Select, Switch, Textarea } from '@van-nav/ui';
import { api } from '../lib/api.ts';
import { useToast } from '../lib/toast.tsx';

export interface ToolFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTool: Tool | null;
  cloningTool?: Tool | null;
  catelogs: Catelog[];
  onCatelogCreated?: () => Promise<void>;
  onSubmit: (payload: AddToolInput & { id?: number }) => Promise<void>;
}

export function ToolFormModal({
  open,
  onOpenChange,
  editingTool,
  cloningTool,
  catelogs,
  onCatelogCreated,
  onSubmit,
}: ToolFormModalProps) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [internalUrl, setInternalUrl] = useState('');
  const [logo, setLogo] = useState('');
  const [catelogId, setCatelogId] = useState<string>('');
  const [catelogName, setCatelogName] = useState('');
  const [inlineNewCatOpen, setInlineNewCatOpen] = useState(false);
  const [inlineNewCatName, setInlineNewCatName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [desc, setDesc] = useState('');
  const [sort, setSort] = useState(0);
  const [hide, setHide] = useState(false);
  const [shortCode, setShortCode] = useState('');
  const [openMode, setOpenMode] = useState<OpenMode>('default');

  const flatCats = flattenCatelogTree(buildCatelogTree(catelogs));
  const mode = editingTool ? 'edit' : cloningTool ? 'clone' : 'create';
  const sourceTool = editingTool ?? cloningTool ?? null;

  useEffect(() => {
    if (!open) return;
    if (sourceTool) {
      setName(sourceTool.name);
      setUrl(sourceTool.url);
      setInternalUrl(sourceTool.internalUrl || '');
      setLogo(sourceTool.logo || '');
      setCatelogId(sourceTool.catelogId ? String(sourceTool.catelogId) : '');
      setCatelogName(sourceTool.catelog || '');
      setTags([...(sourceTool.tags || [])]);
      setDesc(sourceTool.desc || '');
      setSort(sourceTool.sort || 0);
      setHide(Boolean(sourceTool.hide));
      setShortCode(mode === 'edit' ? (sourceTool.shortCode || '') : '');
      setOpenMode(sourceTool.openMode || 'default');
    } else {
      setName('');
      setUrl('');
      setInternalUrl('');
      setLogo('');
      setCatelogId(flatCats[0] ? String(flatCats[0].id) : '');
      setCatelogName(flatCats[0]?.name || '');
      setTags([]);
      setDesc('');
      setSort(0);
      setHide(false);
      setShortCode('');
      setOpenMode('default');
    }
    setTagDraft('');
    setInlineNewCatOpen(false);
    setInlineNewCatName('');
  }, [open, editingTool, cloningTool]);

  const addTagFromDraft = () => {
    const cleaned = tagDraft
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (cleaned.length === 0) return;
    const merged = Array.from(new Set([...tags, ...cleaned]));
    setTags(merged);
    setTagDraft('');
  };

  const handleImageFile = (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error('图标文件不能超过 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogo(reader.result);
        toast.success('图标已转为内联数据');
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
    if (item) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        handleImageFile(file);
      }
    }
  };

  const handleInlineCreateCatelog = async () => {
    const trimmed = inlineNewCatName.trim();
    if (!trimmed) return;
    try {
      setCreatingCat(true);
      const created = await api.addCatelog({
        name: trimmed,
        parentId: catelogId ? Number(catelogId) : null,
      });
      await onCatelogCreated?.();
      setCatelogId(String(created.id));
      setCatelogName(trimmed);
      setInlineNewCatName('');
      setInlineNewCatOpen(false);
      toast.success(`已新建分类「${trimmed}」`);
    } catch (err) {
      toast.error((err as Error).message || '新建分类失败');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('请填写工具名称');
      return;
    }
    if (!url.trim() && !internalUrl.trim()) {
      toast.error('外网网址与内网网址至少填写一项');
      return;
    }
    const pendingTags = tagDraft.trim()
      ? Array.from(new Set([...tags, ...tagDraft.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean)]))
      : tags;

    const selectedCat = catelogId ? flatCats.find((c) => String(c.id) === catelogId) : undefined;
    try {
      setSaving(true);
      await onSubmit({
        id: editingTool?.id,
        name: name.trim(),
        url: url.trim(),
        internalUrl: internalUrl.trim(),
        logo: logo.trim(),
        catelogId: selectedCat ? selectedCat.id : null,
        catelog: selectedCat ? selectedCat.name : catelogName.trim(),
        tags: pendingTags,
        desc: desc.trim(),
        sort: Number(sort) || 0,
        hide,
        shortCode: shortCode.trim(),
        openMode,
      });
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'edit' ? '编辑工具' : mode === 'clone' ? '克隆工具' : '新增工具'}
      description={mode === 'clone'
        ? '已复制原工具信息，修改后点击「保存并新建」才会创建新工具；唯一短链已清空，可重新填写'
        : '支持外网/内网双地址、多级分类、多标签、自定义短链及页内嵌入模式'}
      size="lg"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="submit" form="tool-editor-form" variant="primary" loading={saving}>
            {mode === 'edit' ? '保存修改' : mode === 'clone' ? '保存并新建' : '确认添加'}
          </Button>
        </>
      }
    >
      <form id="tool-editor-form" onSubmit={handleSave} onPaste={handlePaste} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="名称 *">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：GitHub / Grafana"
              required
            />
          </Field>
          <Field label="所属分类" hint="可直接内联新建分类">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Select
                  value={catelogId}
                  onChange={(e) => {
                    setCatelogId(e.target.value);
                    const found = flatCats.find((c) => String(c.id) === e.target.value);
                    setCatelogName(found?.name ?? '');
                  }}
                >
                  <option value="">未分类 / 顶级</option>
                  {flatCats.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {'— '.repeat(c.depth)}
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  title="快速新建分类（若已选分类则作为其子分类）"
                  data-testid="inline-add-cat-toggle"
                  onClick={() => setInlineNewCatOpen((v) => !v)}
                >
                  <FolderPlus className="h-4 w-4" />
                </Button>
              </div>
              {inlineNewCatOpen && (
                <div className="flex items-center gap-1.5">
                  <Input
                    value={inlineNewCatName}
                    onChange={(e) => setInlineNewCatName(e.target.value)}
                    placeholder={catelogId ? '新建子分类名称…' : '新建顶级分类名称…'}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleInlineCreateCatelog();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={creatingCat}
                    onClick={handleInlineCreateCatelog}
                  >
                    添加
                  </Button>
                </div>
              )}
            </div>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="主网址 (外网)" hint="纯内网工具可留空">
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com（纯内网可留空）"
            />
          </Field>
          <Field label="内网网址" hint="外网/内网至少填一项">
            <Input
              value={internalUrl}
              onChange={(e) => setInternalUrl(e.target.value)}
              placeholder="http://192.168.1.10:3000"
            />
          </Field>
        </div>

        <Field label="标签 (Tags)" hint="回车或逗号添加，支持多标签筛选">
          <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)]">
            {tags.map((tg) => (
              <span
                key={tg}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-[var(--vn-radius-pill)] bg-[var(--vn-accent-soft)] text-[var(--vn-accent)]"
              >
                #{tg}
                <button
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((x) => x !== tg))}
                  className="hover:opacity-75 cursor-pointer"
                  aria-label={`移除标签 ${tg}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTagFromDraft();
                }
              }}
              onBlur={addTagFromDraft}
              placeholder="输入标签后按回车…"
              className="flex-1 min-w-[120px] bg-transparent text-sm text-[var(--vn-fg)] placeholder:text-[var(--vn-fg-subtle)] focus:outline-none"
            />
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="自定义短链" hint="/s/<slug>">
            <Input
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value)}
              placeholder="例如：gh"
            />
          </Field>
          <Field label="打开方式">
            <Select value={openMode} onChange={(e) => setOpenMode(e.target.value as OpenMode)}>
              <option value="default">跟随全局默认</option>
              <option value="blank">新标签页打开</option>
              <option value="self">当前页打开</option>
              <option value="iframe">页内 iframe 嵌入</option>
            </Select>
          </Field>
          <Field label="排序权重" hint="越小越靠前">
            <Input
              type="number"
              value={sort}
              onChange={(e) => setSort(Number(e.target.value))}
            />
          </Field>
        </div>

        <Field label="图标 URL" hint="留空自动抓取，支持直接 Ctrl+V 粘贴图片">
          <div className="flex items-center gap-2">
            <Input
              value={logo}
              onChange={(e) => setLogo(e.target.value)}
              placeholder="https://... 或粘贴/上传图片"
            />
            <label className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)] hover:bg-[var(--vn-surface-hover)] cursor-pointer shrink-0">
              <Upload className="h-3.5 w-3.5" />
              上传
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageFile(file);
                }}
              />
            </label>
          </div>
        </Field>

        <Field label="描述">
          <Textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="简短介绍，支持拼音和关键词搜索"
            rows={2}
          />
        </Field>

        <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
          <div>
            <div className="text-sm font-medium text-[var(--vn-fg)]">隐藏此工具</div>
            <div className="text-xs text-[var(--vn-fg-muted)]">仅管理员登录后可见，未登录访客不可见</div>
          </div>
          <Switch checked={hide} onCheckedChange={setHide} aria-label="隐藏此工具" />
        </div>
      </form>
    </Modal>
  );
}
