import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catelog, Tool } from '@van-nav/contracts';
import { ToolsTab } from '../src/pages/admin/tabs/ToolsTab.tsx';

const mocks = vi.hoisted(() => ({
  addTool: vi.fn(),
  updateTool: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('../src/lib/api.ts', () => ({
  api: {
    addTool: mocks.addTool,
    updateTool: mocks.updateTool,
  },
}));

vi.mock('../src/lib/toast.tsx', () => ({
  useToast: () => mocks,
}));

vi.mock('../src/pages/admin/AdminLayout.tsx', () => ({
  useAdminData: () => ({
    data: { tools: [sourceTool], catelogs: [category], tags: sourceTool.tags },
    refresh: mocks.refresh,
  }),
}));

const sourceTool: Tool = {
  id: 17,
  syncUuid: 'original-tool-uuid',
  name: '云控制台',
  url: 'https://console.example.com',
  internalUrl: 'http://192.168.1.10:3000',
  logo: 'https://console.example.com/icon.png',
  catelog: '云服务',
  catelogId: 2,
  tags: ['云计算', '运维'],
  desc: '生产集群管理入口',
  sort: 5,
  hide: true,
  shortCode: 'cloud',
  openMode: 'iframe',
  updatedAt: '2026-12-17T00:00:00Z',
  revision: 3,
};

const category: Catelog = {
  id: 2,
  syncUuid: 'category-uuid',
  name: '云服务',
  parentId: null,
  sort: 1,
  hide: false,
  updatedAt: '',
  revision: 1,
};

function openClone() {
  fireEvent.click(screen.getByRole('button', { name: `克隆工具 ${sourceTool.name}` }));
  return within(screen.getByRole('dialog', { name: '克隆工具' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  });
  mocks.addTool.mockResolvedValue(18);
  mocks.updateTool.mockResolvedValue(undefined);
  mocks.refresh.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('tool cloning', () => {
  it('opens a prefilled draft without creating or updating a tool', () => {
    render(<ToolsTab />);
    const dialog = openClone();

    expect(dialog.getByPlaceholderText('例如：GitHub / Grafana').getAttribute('value')).toBe(sourceTool.name);
    expect(dialog.getByPlaceholderText('https://example.com（纯内网可留空）').getAttribute('value')).toBe(sourceTool.url);
    expect(dialog.getByPlaceholderText('http://192.168.1.10:3000').getAttribute('value')).toBe(sourceTool.internalUrl);
    expect(dialog.getByPlaceholderText('https://... 或粘贴/上传图片').getAttribute('value')).toBe(sourceTool.logo);
    expect((dialog.getByPlaceholderText('简短介绍，支持拼音和关键词搜索') as HTMLTextAreaElement).value).toBe(sourceTool.desc);
    expect((dialog.getByRole('combobox', { name: /所属分类/ }) as HTMLSelectElement).value).toBe('2');
    expect((dialog.getByRole('combobox', { name: '打开方式' }) as HTMLSelectElement).value).toBe('iframe');
    expect(dialog.getByRole('spinbutton').getAttribute('value')).toBe('5');
    expect(dialog.getByRole('switch', { name: '隐藏此工具' }).getAttribute('aria-checked')).toBe('true');
    expect(dialog.getByText('#云计算')).toBeTruthy();
    expect(dialog.getByText('#运维')).toBeTruthy();
    expect(dialog.getByPlaceholderText('例如：gh').getAttribute('value')).toBe('');
    expect(mocks.addTool).not.toHaveBeenCalled();
    expect(mocks.updateTool).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it.each(['取消', 'Close'])('discards a clone on %s and keeps normal add and edit modes intact', async (closeButton) => {
    render(<ToolsTab />);
    const dialog = openClone();
    fireEvent.change(dialog.getByPlaceholderText('例如：GitHub / Grafana'), { target: { value: '未保存的副本' } });
    fireEvent.click(dialog.getByTestId('inline-add-cat-toggle'));
    fireEvent.change(dialog.getByPlaceholderText('新建子分类名称…'), { target: { value: '临时分类' } });
    fireEvent.click(dialog.getByRole('button', { name: closeButton }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.addTool).not.toHaveBeenCalled();
    expect(mocks.updateTool).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('add-tool-btn'));
    const addDialog = within(screen.getByRole('dialog', { name: '新增工具' }));
    expect(addDialog.getByPlaceholderText('例如：GitHub / Grafana').getAttribute('value')).toBe('');
    expect(addDialog.queryByPlaceholderText(/新建.*分类名称/)).toBeNull();
    fireEvent.click(addDialog.getByRole('button', { name: '取消' }));

    const reopened = openClone();
    expect(reopened.getByPlaceholderText('例如：GitHub / Grafana').getAttribute('value')).toBe(sourceTool.name);
    expect(reopened.queryByPlaceholderText(/新建.*分类名称/)).toBeNull();
    fireEvent.click(reopened.getByRole('button', { name: '取消' }));

    fireEvent.click(screen.getByRole('button', { name: `编辑工具 ${sourceTool.name}` }));
    const editDialog = within(screen.getByRole('dialog', { name: '编辑工具' }));
    expect(editDialog.getByPlaceholderText('例如：gh').getAttribute('value')).toBe(sourceTool.shortCode);
    fireEvent.click(editDialog.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(mocks.updateTool).toHaveBeenCalledOnce());
    expect(mocks.updateTool).toHaveBeenCalledWith(expect.objectContaining({ id: sourceTool.id, shortCode: sourceTool.shortCode }));
    expect(mocks.addTool).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('creates a new tool only after saving, without reusing the source identity', async () => {
    render(<ToolsTab />);
    const dialog = openClone();
    fireEvent.change(dialog.getByPlaceholderText('例如：GitHub / Grafana'), { target: { value: ' 测试云控制台 ' } });
    fireEvent.change(dialog.getByPlaceholderText('例如：gh'), { target: { value: 'cloud-test' } });
    fireEvent.change(dialog.getByPlaceholderText('输入标签后按回车…'), { target: { value: '测试' } });
    fireEvent.click(dialog.getByRole('button', { name: '保存并新建' }));

    await waitFor(() => expect(mocks.addTool).toHaveBeenCalledOnce());
    expect(mocks.addTool).toHaveBeenCalledWith({
      id: undefined,
      name: '测试云控制台',
      url: sourceTool.url,
      internalUrl: sourceTool.internalUrl,
      logo: sourceTool.logo,
      catelogId: sourceTool.catelogId,
      catelog: sourceTool.catelog,
      tags: [...sourceTool.tags, '测试'],
      desc: sourceTool.desc,
      sort: sourceTool.sort,
      hide: sourceTool.hide,
      shortCode: 'cloud-test',
      openMode: sourceTool.openMode,
    });
    expect(mocks.updateTool).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(sourceTool.name).toBe('云控制台');
    expect(sourceTool.tags).toEqual(['云计算', '运维']);
    expect(sourceTool.shortCode).toBe('cloud');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps an unsaved clone open when creation fails and allows retrying', async () => {
    mocks.addTool.mockRejectedValueOnce(new Error('短链已存在'));
    render(<ToolsTab />);
    const dialog = openClone();
    fireEvent.change(dialog.getByPlaceholderText('例如：gh'), { target: { value: 'cloud' } });
    fireEvent.click(dialog.getByRole('button', { name: '保存并新建' }));

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('短链已存在'));
    expect(screen.getByRole('dialog', { name: '克隆工具' })).toBeTruthy();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.updateTool).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByPlaceholderText('例如：gh'), { target: { value: 'cloud-test' } });
    fireEvent.click(dialog.getByRole('button', { name: '保存并新建' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.addTool).toHaveBeenCalledTimes(2);
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});
