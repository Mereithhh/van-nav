import type { DesignSystemManifest } from '@van-nav/contracts';
import classicManifest from '../../../../design-systems/classic/manifest.json';
import studioManifest from '../../../../design-systems/studio/manifest.json';
import editorialManifest from '../../../../design-systems/editorial/manifest.json';
import glassManifest from '../../../../design-systems/glass/manifest.json';
import terminalManifest from '../../../../design-systems/terminal/manifest.json';

export const DESIGN_PRESETS: DesignSystemManifest[] = [
  classicManifest as DesignSystemManifest,
  studioManifest as DesignSystemManifest,
  editorialManifest as DesignSystemManifest,
  glassManifest as DesignSystemManifest,
  terminalManifest as DesignSystemManifest,
];

export const VALID_PRESET_IDS = new Set(DESIGN_PRESETS.map((p) => p.id));

export function normalizePresetId(id?: string): string {
  if (id && VALID_PRESET_IDS.has(id)) return id;
  return 'classic';
}

export function getPresetManifest(id?: string): DesignSystemManifest {
  const norm = normalizePresetId(id);
  return DESIGN_PRESETS.find((p) => p.id === norm) || DESIGN_PRESETS[0];
}
