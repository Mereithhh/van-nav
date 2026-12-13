import type { Catelog, CatelogTreeNode, Tool } from './types.ts';

/**
 * Builds a deterministic hierarchical category tree from flat categories + tools.
 * Orphan parentIds gracefully promote to root so broken parent references never hide nodes.
 */
export function buildCatelogTree(
  catelogs: Catelog[],
  tools: Tool[] = [],
): CatelogTreeNode[] {
  const byId = new Map<number, CatelogTreeNode>();
  const byName = new Map<string, CatelogTreeNode>();

  const sorted = [...catelogs].sort((a, b) => a.sort - b.sort || a.id - b.id);
  for (const c of sorted) {
    const node: CatelogTreeNode = {
      ...c,
      parentId: c.parentId && c.parentId > 0 ? c.parentId : null,
      children: [],
      depth: 0,
      path: c.name,
      toolCount: 0,
    };
    byId.set(c.id, node);
    if (!byName.has(c.name)) {
      byName.set(c.name, node);
    }
  }

  for (const t of tools) {
    const node =
      (t.catelogId ? byId.get(t.catelogId) : undefined) ?? byName.get(t.catelog);
    if (node) {
      node.toolCount += 1;
    }
  }

  const roots: CatelogTreeNode[] = [];
  for (const node of byId.values()) {
    const parent =
      node.parentId && node.parentId !== node.id ? byId.get(node.parentId) : undefined;
    if (parent && !wouldCreateCycle(node.id, parent.id, byId)) {
      parent.children.push(node);
    } else {
      node.parentId = null;
      roots.push(node);
    }
  }

  const annotate = (nodes: CatelogTreeNode[], depth: number, prefix: string): number => {
    let subtotal = 0;
    for (const node of nodes) {
      node.depth = depth;
      node.path = prefix ? `${prefix} / ${node.name}` : node.name;
      const childTools = annotate(node.children, depth + 1, node.path);
      node.toolCount += childTools;
      subtotal += node.toolCount;
    }
    return subtotal;
  };
  annotate(roots, 0, '');
  return roots;
}

function wouldCreateCycle(
  nodeId: number,
  candidateParentId: number,
  byId: Map<number, CatelogTreeNode>,
): boolean {
  let cursor: number | null = candidateParentId;
  const visited = new Set<number>([nodeId]);
  while (cursor != null) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const parent = byId.get(cursor);
    cursor = parent?.parentId ?? null;
  }
  return false;
}

export function flattenCatelogTree(nodes: CatelogTreeNode[]): CatelogTreeNode[] {
  const out: CatelogTreeNode[] = [];
  const walk = (list: CatelogTreeNode[]) => {
    for (const n of list) {
      out.push(n);
      if (n.children.length > 0) {
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return out;
}

/**
 * Returns the set of category IDs and names for a node and all of its descendants.
 */
export function collectDescendantKeys(
  tree: CatelogTreeNode[],
  targetId: number,
): { ids: Set<number>; names: Set<string> } {
  const ids = new Set<number>();
  const names = new Set<string>();

  const collect = (node: CatelogTreeNode) => {
    ids.add(node.id);
    names.add(node.name);
    for (const child of node.children) {
      collect(child);
    }
  };

  const find = (nodes: CatelogTreeNode[]): boolean => {
    for (const n of nodes) {
      if (n.id === targetId) {
        collect(n);
        return true;
      }
      if (find(n.children)) return true;
    }
    return false;
  };

  find(tree);
  return { ids, names };
}
