import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');
const placement = JSON.parse(readFileSync(resolve(root, 'design/mascot-placement.json'), 'utf8'));

describe('approved asset contract', () => {
  it('retains all 54 reference views and 13 poses', () => {
    expect(placement.screens).toHaveLength(54);
    expect(Object.keys(placement.pose_assets)).toHaveLength(13);
  });

  it('resolves every approved pose without a sleeping substitution', () => {
    for (const [key, value] of Object.entries(placement.pose_assets)) {
      expect(key).not.toMatch(/sleep|cushion/);
      const pose = value as { original: string; ui: string };
      expect(existsSync(resolve(root, 'design', pose.original))).toBe(true);
      expect(existsSync(resolve(root, 'design', pose.ui))).toBe(true);
    }
    for (const screen of placement.screens) {
      for (const pose of screen.poses) expect(placement.pose_assets).toHaveProperty(pose);
    }
  });
});
