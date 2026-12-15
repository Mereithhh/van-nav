import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { SearchEngine } from '@van-nav/contracts';
import { Badge, Button, Field, Input, Modal, Switch } from '@van-nav/ui';
import { api } from '../../../lib/api.ts';
import { useToast } from '../../../lib/toast.tsx';

export function SearchEnginesTab() {
  const toast = useToast();
  const [engines, setEngines] = useState<SearchEngine[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SearchEngine | null>(null);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [queryParam, setQueryParam] = useState('q');
  const [logo, setLogo] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setEngines(await api.getAllSearchEngines());
    } catch (err) {
      toast.error((err as Error).message || '加载搜索引擎失败');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = (eng: SearchEngine | null) => {
    setEditing(eng);
    setName(eng?.name || '');
    setBaseUrl(eng?.baseUrl || '');
    setQueryParam(eng?.queryParam || 'q');
    setLogo(eng?.logo || '');
    setEnabled(eng ? eng.enabled : true);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !queryParam.trim() || !/^https?:\/\//i.test(baseUrl.trim())) {
      toast.error('请填写名称、查询参数名和有效的 HTTP 或 HTTPS 地址');
      return;
    }
    try {
      setSaving(true);
      if (editing) {
        await api.updateSearchEngine({
          ...editing,
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          queryParam: queryParam.trim(),
          logo: logo.trim(),
          enabled,
        });
        toast.success('已更新搜索引擎');
      } else {
        await api.addSearchEngine({
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          queryParam: queryParam.trim(),
          logo: logo.trim(),
          sort: engines.length + 1,
          enabled,
        });
        toast.success('已添加搜索引擎');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="vn-display text-lg font-semibold">搜索引擎管理</h2>
          <p className="text-xs text-[var(--vn-fg-muted)]">
            排在首位的启用搜索引擎将作为首页搜索框无匹配结果时按回车直达的默认搜索引擎
          </p>
        </div>
        <Button size="sm" variant="primary" onClick={() => openModal(null)}>
          <Plus className="h-3.5 w-3.5" />
          新增搜索引擎
        </Button>
      </div>

      <div className="vn-surface overflow-x-auto">
        <table className="vn-admin-table vn-searchengines w-full text-left border-collapse">
          <thead className="whitespace-nowrap">
            <tr className="border-b border-[var(--vn-border)] text-xs text-[var(--vn-fg-subtle)] bg-[var(--vn-bg-subtle)]/50">
              <th className="py-2.5 px-4 font-medium">名称</th>
              <th className="py-2.5 px-3 font-medium">搜索地址</th>
              <th className="py-2.5 px-3 font-medium">查询参数</th>
              <th className="py-2.5 px-3 font-medium">状态</th>
              <th className="py-2.5 px-4 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {engines.map((eng) => (
              <tr key={eng.id} className="border-b border-[var(--vn-border)]/70">
                <td className="py-2.5 px-4 text-sm font-medium">{eng.name}</td>
                <td className="py-2.5 px-3 text-xs text-[var(--vn-fg-muted)] vn-mono">
                  {eng.baseUrl}
                </td>
                <td className="py-2.5 px-3 text-xs vn-mono"><span className="sm:hidden">参数 </span>{eng.queryParam}</td>
                <td className="py-2.5 px-3">
                  {eng.enabled ? (
                    <Badge tone="success">启用</Badge>
                  ) : (
                    <Badge tone="neutral">停用</Badge>
                  )}
                </td>
                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <Button size="sm" variant="ghost" aria-label={`编辑搜索引擎 ${eng.name}`} onClick={() => openModal(eng)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="danger" aria-label={`删除搜索引擎 ${eng.name}`}
                      onClick={async () => {
                        if (!window.confirm(`确认删除「${eng.name}」？`)) return;
                        try {
                          await api.deleteSearchEngine(eng.id);
                          toast.success('已删除搜索引擎');
                          await load();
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
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? '编辑搜索引擎' : '新增搜索引擎'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              取消
            </Button>
            <Button type="submit" form="se-form" variant="primary" loading={saving}>
              保存
            </Button>
          </>
        }
      >
        <form id="se-form" onSubmit={handleSave} className="space-y-4">
          <Field label="名称 *">
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="基础搜索 URL *" hint="例如：https://www.google.com/search">
            <Input type="url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required />
          </Field>
          <Field label="查询参数名 *" hint="例如：q 或 wd">
            <Input value={queryParam} onChange={(e) => setQueryParam(e.target.value)} required />
          </Field>
          <Field label="图标（可选）">
            <Input value={logo} onChange={(e) => setLogo(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between p-3 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)]">
            <span className="text-sm font-medium">启用该搜索引擎</span>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>
        </form>
      </Modal>
    </div>
  );
}
