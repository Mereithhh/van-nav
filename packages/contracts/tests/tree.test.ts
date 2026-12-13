import { describe, expect, it } from 'vitest';
import { buildCatelogTree, collectDescendantKeys, flattenCatelogTree } from '../src/tree.ts';
import type { Catelog, Tool } from '../src/types.ts';

const baseCat = (id: number, name: string, parentId: number | null, sort = 0): Catelog => ({
  id,
  syncUuid: `c-${id}`,
  name,
  parentId,
  sort,
  hide: false,
  updatedAt: '2026-12-13T00:00:00Z',
  revision: 1,
});

const baseTool = (id: number, name: string, catelog: string, catelogId: number): Tool => ({
  id,
  syncUuid: `t-${id}`,
  name,
  url: `https://example.com/${id}`,
  internalUrl: '',
  logo: '',
  catelog,
  catelogId,
  tags: [],
  desc: '',
  sort: 0,
  hide: false,
  shortCode: '',
  openMode: 'default',
  updatedAt: '2026-12-13T00:00:00Z',
  revision: 1,
});

describe('buildCatelogTree', () => {
  it('builds nested hierarchy, computes breadcrumb paths, and aggregates tool counts', () => {
    const catelogs = [
      baseCat(1, '开发', null, 1),
      baseCat(2, '云服务', 1, 1),
      baseCat(3, 'AWS', 2, 1),
      baseCat(4, '设计', null, 2),
    ];
    const tools = [
      baseTool(10, 'GitHub', '开发', 1),
      baseTool(11, 'EC2', 'AWS', 3),
      baseTool(12, 'Figma', '设计', 4),
    ];

    const tree = buildCatelogTree(catelogs, tools);
    expect(tree).toHaveLength(2);
    expect(tree[0].name).toBe('开发');
    expect(tree[0].toolCount).toBe(2);
    expect(tree[0].children[0].path).toBe('开发 / 云服务');
    expect(tree[0].children[0].children[0].path).toBe('开发 / 云服务 / AWS');
    expect(tree[0].children[0].children[0].depth).toBe(2);

    const flat = flattenCatelogTree(tree);
    expect(flat.map((n) => n.name)).toEqual(['开发', '云服务', 'AWS', '设计']);

    const desc = collectDescendantKeys(tree, 1);
    expect([...desc.ids].sort()).toEqual([1, 2, 3]);
    expect(desc.names.has('AWS')).toBe(true);
  });

  it('safely breaks cycles instead of infinite looping', () => {
    const catelogs = [baseCat(1, 'A', 2), baseCat(2, 'B', 1)];
    const tree = buildCatelogTree(catelogs);
    expect(flattenCatelogTree(tree)).toHaveLength(2);
  });
});
