import { describe, expect, it } from 'vitest';
import type { Tool } from '@van-nav/contracts';
import { matchTool } from '../src/lib/search.ts';

const sampleTool: Tool = {
  id: 1,
  syncUuid: 'u1',
  name: '阿里云控制台',
  url: 'https://home.console.aliyun.com',
  internalUrl: 'http://10.0.0.10:8080',
  logo: '',
  catelog: '云服务',
  catelogId: 2,
  tags: ['云计算', 'ECS'],
  desc: '生产集群管理入口',
  sort: 1,
  hide: false,
  shortCode: 'ali',
  openMode: 'default',
  updatedAt: '',
  revision: 1,
};

describe('matchTool', () => {
  it('matches by pinyin initials, tags, shortCode, and internal URL', () => {
    expect(matchTool(sampleTool, 'aly')).toBe(true);
    expect(matchTool(sampleTool, 'ecs')).toBe(true);
    expect(matchTool(sampleTool, 'ali')).toBe(true);
    expect(matchTool(sampleTool, '10.0.0.10')).toBe(true);
    expect(matchTool(sampleTool, 'not-found-xyz')).toBe(false);
  });
});
