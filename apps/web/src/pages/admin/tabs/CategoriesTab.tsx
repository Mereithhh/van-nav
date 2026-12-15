import { useMemo, useState } from 'react';
import { ChevronRight, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { collectDescendantKeys, buildCatelogTree, flattenCatelogTree, type Catelog } from '@van-nav/contracts';
import { Badge, Button, Field, Input, Modal, Select, Switch } from '@van-nav/ui';
import { api } from '../../../lib/api.ts';
import { useToast } from '../../../lib/toast.tsx';
import { useAdminData } from '../AdminLayout.tsx';

export function CategoriesTab() {
  const { data, refresh } = useAdminData();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Catelog | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [sort, setSort] = useState(0);
  const [hide, setHide] = useState(false);
  const [saving, setSaving] = useState(false);

  const catelogs = data?.catelogs ?? [];
  const tools = data?.tools ?? [];

  const excludedParents = useMemo(() => editing
    ? collectDescendantKeys(buildCatelogTree(catelogs), editing.id).ids
    : new Set<number>(), [editing, catelogs]);
  const flatNodes = useMemo(
    () => flattenCatelogTree(buildCatelogTree(catelogs, tools)),
    [catelogs, tools],
  );

  const openCreate = (defaultParentId?: number) => {
    setEditing(null);
    setName('');
    setParentId(defaultParentId ? String(defaultParentId) : '');
    setSort(0);
    setHide(false);
    setModalOpen(true);
  };

  const openEdit = (cat: Catelog) => {
    setEditing(cat);
    setName(cat.name);
    setParentId(cat.parentId ? String(cat.parentId) : '');
    setSort(cat.sort);
    setHide(cat.hide);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('请输入分类名称');
    const pid = parentId ? Number(parentId) : null;
    if (catelogs.some((c) => c.id !== editing?.id && (c.parentId || null) === pid && c.name === name.trim())) {
      return toast.error('该层级已有同名分类');
    }
    try {
      setSaving(true);
      if (editing) {
        await api.updateCatelog({
          id: editing.id,
          name: name.trim(),
          parentId: pid,
          sort: Number(sort) || 0,
          hide,
        });
        toast.success('分类已更新');
      } else {
        await api.addCatelog({
          name: name.trim(),
          parentId: pid,
          sort: Number(sort) || 0,
          hide,
        });
        toast.success('分类已创建');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      toast.error((err as Error).message || '保存分类失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="vn-display text-lg font-semibold">多级分类管理</h2>
          <p className="text-xs text-[var(--vn-fg-muted)]">
            支持任意层级嵌套目录，与浏览器书签文件夹树一一对应；删除父分类时子分类自动上移避免孤儿节点
          </p>
        </div>
        <Button size="sm" variant="primary" data-testid="add-catelog-btn" onClick={() => openCreate()}>
          <FolderPlus className="h-3.5 w-3.5" />
          新建分类
        </Button>
      </div>

      <div className="vn-surface overflow-x-auto">
        <table className="vn-admin-table vn-categories w-full text-left border-collapse">
          <thead className="whitespace-nowrap">
            <tr className="border-b border-[var(--vn-border)] text-xs text-[var(--vn-fg-subtle)] bg-[var(--vn-bg-subtle)]/50">
              <th className="py-2.5 px-4 font-medium">分类层级</th>
              <th className="py-2.5 px-3 font-medium">完整路径</th>
              <th className="py-2.5 px-3 font-medium">工具数</th>
              <th className="py-2.5 px-3 font-medium">排序</th>
              <th className="py-2.5 px-3 font-medium">可见性</th>
              <th className="py-2.5 px-4 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {flatNodes.map((node) => (
              <tr
                key={node.id}
                className="border-b border-[var(--vn-border)]/70 hover:bg-[var(--vn-bg-subtle)]/50"
              >
                <td className="py-2.5 px-4">
                  <div
                    className="flex items-center gap-1.5 text-sm font-medium text-[var(--vn-fg)]"
                    style={{ paddingLeft: `${Math.min(node.depth, 5) * 20}px` }}
                  >
                    {node.depth > 0 && (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--vn-fg-subtle)]" />
                    )}
                    <span>{node.name}</span>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-xs text-[var(--vn-fg-muted)]">{node.path}</td>
                <td className="py-2.5 px-3 text-xs vn-mono"><span className="sm:hidden">工具 </span>{node.toolCount}</td>
                <td className="py-2.5 px-3 text-xs vn-mono"><span className="sm:hidden">排序 </span>{node.sort}</td>
                <td className="py-2.5 px-3">
                  {node.hide ? <Badge tone="warning">隐藏</Badge> : <Badge tone="success">公开</Badge>}
                </td>
                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      title="在此分类下新增子分类"
                      onClick={() => openCreate(node.id)}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`编辑分类 ${node.path}`} onClick={() => openEdit(node)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="danger" aria-label={`删除分类 ${node.path}`}
                      onClick={async () => {
                        if (!window.confirm(`删除「${node.path}」？子分类和书签将上移一级，根分类下的直属书签将变为未分类。隐藏内容会保持隐藏。`)) return;
                        try {
                          await api.deleteCatelog(node.id);
                          toast.success('已删除分类');
                          await refresh();
                        } catch (err) {
                          toast.error((err as Error).message || '操作失败，请重试');
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {flatNodes.length === 0 && (
              <tr>
                <td colSpan={6} className="py-12 text-center text-sm text-[var(--vn-fg-muted)]">
                  还没有分类，点击右上角「新建分类」或导入浏览器书签自动生成
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? '编辑分类' : '新建分类'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              取消
            </Button>
            <Button type="submit" form="cat-form" variant="primary" loading={saving}>
              保存
            </Button>
          </>
        }
      >
        <form id="cat-form" onSubmit={handleSave} className="space-y-4">
          <Field label="分类名称 *">
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="父分类" hint="留空表示顶级分类">
            <Select value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">（无 — 作为顶级分类）</option>
              {flatNodes
                .filter((c) => !excludedParents.has(c.id))
                .map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {'— '.repeat(c.depth)}
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="排序权重" hint="越小越靠前">
            <Input type="number" value={sort} onChange={(e) => setSort(Number(e.target.value))} />
          </Field>
          <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
            <div>
              <div className="text-sm font-medium">隐藏分类</div>
              <div className="text-xs text-[var(--vn-fg-muted)]">隐藏后其子分类与内部工具对未登录访客均不可见</div>
            </div>
            <Switch checked={hide} onCheckedChange={setHide} aria-label="隐藏分类" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
