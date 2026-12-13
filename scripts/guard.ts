import fs from 'node:fs/promises';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');

interface GuardFailure {
  check: string;
  file: string;
  detail: string;
}

const failures: GuardFailure[] = [];

async function walkFiles(dir: string, exts: Set<string>): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.output' || entry.name === '.wxt' || entry.name === 'build') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full, exts)));
    } else if (exts.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

// 1. Validate all bundled design-systems against _schema/tokens.schema.json
async function checkDesignSystems() {
  const schemaPath = path.join(repoRoot, 'design-systems/_schema/tokens.schema.json');
  const schema = JSON.parse(await fs.readFile(schemaPath, 'utf8')) as { requiredTokens: string[] };
  const dsRoot = path.join(repoRoot, 'design-systems');
  const entries = await fs.readdir(dsRoot, { withFileTypes: true });
  const presetDirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('_'));

  if (presetDirs.length < 4) {
    failures.push({
      check: 'design-systems',
      file: 'design-systems/',
      detail: `Expected at least 4 design-system presets, found ${presetDirs.length}`,
    });
  }

  for (const dir of presetDirs) {
    const slug = dir.name;
    const base = path.join(dsRoot, slug);
    const manifestPath = path.join(base, 'manifest.json');
    const designPath = path.join(base, 'DESIGN.md');
    const tokensPath = path.join(base, 'tokens.css');

    for (const [label, filePath] of [
      ['manifest.json', manifestPath],
      ['DESIGN.md', designPath],
      ['tokens.css', tokensPath],
    ] as const) {
      try {
        await fs.access(filePath);
      } catch {
        failures.push({
          check: 'design-systems',
          file: path.relative(repoRoot, filePath),
          detail: `Missing required ${label} in design-system ${slug}`,
        });
      }
    }

    try {
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as {
        schemaVersion?: string;
        id?: string;
        name?: string;
      };
      if (manifest.schemaVersion !== 'van-nav-design-system/v1') {
        failures.push({
          check: 'design-systems',
          file: path.relative(repoRoot, manifestPath),
          detail: `Invalid schemaVersion: ${manifest.schemaVersion}`,
        });
      }
      if (manifest.id !== slug) {
        failures.push({
          check: 'design-systems',
          file: path.relative(repoRoot, manifestPath),
          detail: `Manifest id (${manifest.id}) must match folder slug (${slug})`,
        });
      }
    } catch (err) {
      failures.push({
        check: 'design-systems',
        file: path.relative(repoRoot, manifestPath),
        detail: `Invalid JSON: ${(err as Error).message}`,
      });
    }

    try {
      const css = await fs.readFile(tokensPath, 'utf8');
      for (const token of schema.requiredTokens) {
        if (!css.includes(`${token}:`)) {
          failures.push({
            check: 'design-systems',
            file: path.relative(repoRoot, tokensPath),
            detail: `Missing required semantic token ${token}`,
          });
        }
      }
      if (!css.includes(`[data-preset="${slug}"][data-theme="dark"]`)) {
        failures.push({
          check: 'design-systems',
          file: path.relative(repoRoot, tokensPath),
          detail: `Missing dark mode override [data-preset="${slug}"][data-theme="dark"]`,
        });
      }
    } catch {
      // already reported above
    }
  }
}

// 2. Style policy: forbid hardcoded hex/rgb/hsl colors in UI source (must use --vn-* semantic tokens)
async function checkStylePolicy() {
  const scanRoots = [
    path.join(repoRoot, 'packages/ui/src'),
    path.join(repoRoot, 'apps/web/src'),
    path.join(repoRoot, 'apps/extension'),
  ];
  const colorRe = /(?<![a-zA-Z0-9_-])#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\s*\(/g;

  for (const root of scanRoots) {
    const files = await walkFiles(root, new Set(['.ts', '.tsx', '.css']));
    for (const file of files) {
      const rel = path.relative(repoRoot, file);
      // Allow avatar deterministic fallback palette and design-system preview swatches
      if (rel.endsWith('avatarPalette.ts') || rel.endsWith('presets.ts')) continue;
      const content = await fs.readFile(file, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (line.includes('guard-allow-color')) return;
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
        const match = line.match(colorRe);
        if (match) {
          failures.push({
            check: 'style-policy',
            file: `${rel}:${idx + 1}`,
            detail: `Hardcoded color (${match.join(', ')}) found; use semantic --vn-* tokens instead`,
          });
        }
      });
    }
  }
}

// 3. Cross-package boundary check: packages/contracts must never import React or browser/DOM apps
async function checkCrossPackageBoundaries() {
  const contractFiles = await walkFiles(path.join(repoRoot, 'packages/contracts/src'), new Set(['.ts', '.tsx']));
  for (const file of contractFiles) {
    const content = await fs.readFile(file, 'utf8');
    if (/from\s+['"](?:react|@van-nav\/ui|@van-nav\/web)/.test(content)) {
      failures.push({
        check: 'boundaries',
        file: path.relative(repoRoot, file),
        detail: 'packages/contracts must remain framework-neutral (no react or app imports)',
      });
    }
  }

  // Ensure Ant Design is completely removed from new apps/web & packages/ui
  for (const root of ['packages/ui/src', 'apps/web/src', 'apps/extension']) {
    const files = await walkFiles(path.join(repoRoot, root), new Set(['.ts', '.tsx']));
    for (const file of files) {
      const content = await fs.readFile(file, 'utf8');
      if (/from\s+['"]antd(?:\/|['"])|from\s+['"]@ant-design\//.test(content)) {
        failures.push({
          check: 'no-legacy-antd',
          file: path.relative(repoRoot, file),
          detail: 'Legacy Ant Design import detected; use @van-nav/ui primitives instead',
        });
      }
    }
  }
}

await checkDesignSystems();
await checkStylePolicy();
await checkCrossPackageBoundaries();

if (failures.length > 0) {
  console.error(`\n[guard] FAILED with ${failures.length} issue(s):\n`);
  for (const f of failures) {
    console.error(`  ✗ [${f.check}] ${f.file}: ${f.detail}`);
  }
  process.exit(1);
}

console.log('[guard] PASS — design systems, token contracts, style policy, and package boundaries verified.');
