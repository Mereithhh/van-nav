import { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  GripVertical,
  ImageDown,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  buildCatelogTree,
  flattenCatelogTree,
  type LinkCheckResult,
  type Tool,
} from '@van-nav/contracts';
import { Badge, Button, Input, Select, cn } from '@van-nav/ui';
import { api } from '../../../lib/api.ts';
import { matchTool } from '../../../lib/search.ts';
import { useToast } from '../../../lib/toast.tsx';
import { ToolFormModal } from '../../../components/ToolFormModal.tsx';
import { ToolIcon } from '../../../components/ToolIcon.tsx';
import { useAdminData } from '../AdminLayout.tsx';

function SortableToolRow({
  tool,
  catPath,
  linkResult,
  selected,
  onToggleSelect,
  onEdit,
  onDelete,
}: {
  tool: Tool;
  catPath: string;
  linkResult?: LinkCheckResult;
  selected: boolean;
  onToggleSelect: (id: number) => void;
  onEdit: (tool: Tool) => void;
  onDelete: (tool: Tool) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tool.id,
  });

  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'border-b border-[var(--vn-border)]/70 hover:bg-[var(--vn-bg-subtle)]/60 transition-colors',
        isDragging && 'opacity-60 bg-[var(--vn-surface-elevated)]',
      )}
    >
      <td className="py-2.5 pl-3 pr-2 w-10">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="text-[var(--vn-fg-subtle)] hover:text-[var(--vn-fg)] cursor-grab"
            aria-label="拖拽排序"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(tool.id)}
            aria-label={`选择 ${tool.name}`}
          />
        </div>
      </td>
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ToolIcon
            name={tool.name}
            logo={tool.logo}
            url={tool.url || tool.internalUrl}
            iconMode="cached"
            faviconFallback="letter"
            compact
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-sm text-[var(--vn-fg)] truncate max-w-[200px]">
                {tool.name}
              </span>
              {!tool.url && tool.internalUrl && <Badge tone="success">仅内网</Badge>}
              {tool.hide && <Badge tone="warning">隐藏</Badge>}
              {tool.shortCode && <Badge tone="accent">/s/{tool.shortCode}</Badge>}
              {tool.openMode === 'iframe' && <Badge tone="neutral">iframe</Badge>}
            </div>
            <div className="text-xs text-[var(--vn-fg-subtle)] truncate max-w-[280px]">
              {tool.url || tool.internalUrl}
            </div>
          </div>
        </div>
      </td>
      <td className="py-2.5 px-3 text-xs text-[var(--vn-fg-muted)]">{catPath || '未分类'}</td>
      <td className="py-2.5 px-3">
        <div className="flex flex-wrap gap-1 max-w-[180px]">
          {(tool.tags || []).map((t) => (
            <Badge key={t} tone="neutral">
              #{t}
            </Badge>
          ))}
        </div>
      </td>
      <td className="py-2.5 px-3 text-xs">
        {linkResult ? (
          linkResult.alive ? (
            <Badge tone="success">
              {linkResult.statusCode} · {linkResult.latencyMs}ms
            </Badge>
          ) : (
            <Badge tone="danger">{linkResult.error || `HTTP ${linkResult.statusCode}`}</Badge>
          )
        ) : (
          <span className="text-[var(--vn-fg-subtle)]">—</span>
        )}
      </td>
      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => onEdit(tool)}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="danger" onClick={() => onDelete(tool)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

export function ToolsTab() {
  const { data, refresh } = useAdminData();
  const toast = useToast();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Tool | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [checkTimeoutSec, setCheckTimeoutSec] = useState(15);
  const [refreshingLogos, setRefreshingLogos] = useState(false);
  const [linkMap, setLinkMap] = useState<Record<number, LinkCheckResult>>({});

  const catelogs = data?.catelogs ?? [];
  const tools = data?.tools ?? [];
  const tags = data?.tags ?? [];

  const flatCats = useMemo(() => flattenCatelogTree(buildCatelogTree(catelogs)), [catelogs]);
  const catPathById = useMemo(
    () => new Map(flatCats.map((c) => [c.id, c.path])),
    [flatCats],
  );

  const visibleTools = useMemo(() => {
    return tools.filter((t) => {
      if (catFilter && String(t.catelogId ?? '') !== catFilter && t.catelog !== catFilter) {
        return false;
      }
      if (tagFilter && !(t.tags || []).includes(tagFilter)) return false;
      if (query.trim() && !matchTool(t, query)) return false;
      return true;
    });
  }, [tools, catFilter, tagFilter, query]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = visibleTools.findIndex((t) => t.id === active.id);
    const newIndex = visibleTools.findIndex((t) => t.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(visibleTools, oldIndex, newIndex);
    try {
      await api.updateToolsSort(reordered.map((t, idx) => ({ id: t.id, sort: idx + 1 })));
      toast.success('已保存拖拽排序');
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '更新排序失败');
    }
  };

  const handleCheckLinks = async () => {
    try {
      setCheckingLinks(true);
      const summary = await api.checkLinks({
        toolIds: selectedIds.length > 0 ? selectedIds : undefined,
        timeoutSeconds: checkTimeoutSec,
      });
      const next: Record<number, LinkCheckResult> = {};
      const deadIds: number[] = [];
      for (const r of summary.results) {
        next[r.id] = r;
        if (!r.alive) deadIds.push(r.id);
      }
      setLinkMap(next);
      if (deadIds.length > 0) {
        setSelectedIds(deadIds);
        toast.info(`检测完成（超时 ${checkTimeoutSec}s）：${summary.alive} 正常，${summary.dead} 异常（已自动勾选异常项）`);
      } else {
        toast.success(`检测完成：全部 ${summary.total} 个链接可访问`);
      }
    } catch (err) {
      toast.error((err as Error).message || '死链检测失败');
    } finally {
      setCheckingLinks(false);
    }
  };

  const handleRefreshLogos = async (onlyMissing: boolean) => {
    try {
      setRefreshingLogos(true);
      const res = await api.refreshLogos({
        toolIds: selectedIds.length > 0 ? selectedIds : undefined,
        onlyMissing,
      });
      toast.success(
        `批量抓取图标完成：更新 ${res.updated} 个，跳过 ${res.skipped} 个，失败 ${res.failed} 个`,
      );
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '批量抓取图标失败');
    } finally {
      setRefreshingLogos(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`确认删除已选中的 ${selectedIds.length} 个工具？`)) return;
    try {
      for (const id of selectedIds) {
        await api.deleteTool(id);
      }
      setSelectedIds([]);
      toast.success('批量删除完成');
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '批量删除失败');
    }
  };

  const handleExportJson = async () => {
    const exported = await api.exportTools();
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'van-nav-tools.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Tool[];
      await api.importTools(parsed);
      toast.success(`成功导入 ${parsed.length} 条记录`);
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || 'JSON 导入失败');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="vn-display text-lg font-semibold">工具与书签管理</h2>
          <p className="text-xs text-[var(--vn-fg-muted)]">
            共 {tools.length} 项 · 支持拖拽排序、多级分类、多标签、短链与死链批量巡检
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <Select
              aria-label="死链检测超时秒数"
              value={String(checkTimeoutSec)}
              onChange={(e) => setCheckTimeoutSec(Number(e.target.value))}
              className="h-8 w-20 text-xs px-2"
            >
              <option value="10">10s</option>
              <option value="15">15s</option>
              <option value="30">30s</option>
              <option value="60">60s</option>
            </Select>
            <Button size="sm" variant="outline" loading={checkingLinks} onClick={handleCheckLinks}>
              <Activity className="h-3.5 w-3.5" />
              检测死链
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            loading={refreshingLogos}
            data-testid="refresh-logos-missing-btn"
            title="补全缺失或加载失败的图标（勾选则仅处理勾选项）"
            onClick={() => handleRefreshLogos(true)}
          >
            <ImageDown className="h-3.5 w-3.5" />
            补全图标
          </Button>
          <Button
            size="sm"
            variant="ghost"
            loading={refreshingLogos}
            title="强制重新抓取全部或已选工具的图标"
            onClick={() => handleRefreshLogos(false)}
          >
            全部重抓图标
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportJson}>
            <Download className="h-3.5 w-3.5" />
            导出 JSON
          </Button>
          <label className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-[var(--vn-radius-sm)] border border-[var(--vn-border)] bg-[var(--vn-surface)] hover:bg-[var(--vn-surface-hover)] cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            导入 JSON
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportJson(file);
                e.target.value = '';
              }}
            />
          </label>
          <Button
            size="sm"
            variant="primary"
            data-testid="add-tool-btn"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新增工具
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="vn-surface p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[var(--vn-fg-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索名称、网址、标签、短链…"
            className="pl-9"
          />
        </div>
        <Select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="w-48"
        >
          <option value="">全部分类</option>
          {flatCats.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {'— '.repeat(c.depth)}
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="w-40"
        >
          <option value="">全部标签</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </Select>
        {selectedIds.length > 0 && (
          <Button size="sm" variant="danger" onClick={handleBatchDelete}>
            <Trash2 className="h-3.5 w-3.5" />
            删除已选 ({selectedIds.length})
          </Button>
        )}
      </div>

      {/* Table */}
      <div className="vn-surface overflow-x-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--vn-border)] text-xs text-[var(--vn-fg-subtle)] bg-[var(--vn-bg-subtle)]/50">
                <th className="py-2.5 pl-3 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={
                      visibleTools.length > 0 && selectedIds.length === visibleTools.length
                    }
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? visibleTools.map((t) => t.id) : [])
                    }
                    aria-label="全选"
                  />
                </th>
                <th className="py-2.5 px-3 font-medium">工具</th>
                <th className="py-2.5 px-3 font-medium">分类路径</th>
                <th className="py-2.5 px-3 font-medium">标签</th>
                <th className="py-2.5 px-3 font-medium">可达性</th>
                <th className="py-2.5 px-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <SortableContext
              items={visibleTools.map((t) => t.id)}
              strategy={verticalListSortingStrategy}
            >
              <tbody>
                {visibleTools.map((tool) => (
                  <SortableToolRow
                    key={tool.id}
                    tool={tool}
                    catPath={
                      (tool.catelogId && catPathById.get(tool.catelogId)) || tool.catelog
                    }
                    linkResult={linkMap[tool.id]}
                    selected={selectedIds.includes(tool.id)}
                    onToggleSelect={(id) =>
                      setSelectedIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                      )
                    }
                    onEdit={(t) => {
                      setEditing(t);
                      setModalOpen(true);
                    }}
                    onDelete={async (t) => {
                      if (!window.confirm(`确认删除「${t.name}」？`)) return;
                      await api.deleteTool(t.id);
                      toast.success('已删除工具');
                      await refresh();
                    }}
                  />
                ))}
                {visibleTools.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-[var(--vn-fg-muted)]">
                      暂无符合条件的工具
                    </td>
                  </tr>
                )}
              </tbody>
            </SortableContext>
          </table>
        </DndContext>
      </div>

      <ToolFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        editingTool={editing}
        catelogs={catelogs}
        onCatelogCreated={refresh}
        onSubmit={async (formData) => {
          if (formData.id) {
            await api.updateTool({ ...formData, id: formData.id });
            toast.success('已更新工具');
          } else {
            await api.addTool(formData);
            toast.success('已新增工具');
          }
          await refresh();
        }}
      />
    </div>
  );
}
