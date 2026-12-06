// PHASE 03: RASCO Sound System — 100 real files, manifest, admission rules (rate limit / priority).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import manifest from '../../src/app/soundManifest.json';
import { admit, MIN_GAP, PRIORITY, SOUND_IDS, type SoundId } from '../../src/app/sound';
import { THEMES } from '../../src/app/prefs';

const root = path.resolve(__dirname, '../..');

describe('sound files (Q76/Q312)', () => {
  it('20 ids x 5 themes = 100 entries', () => {
    expect(SOUND_IDS).toHaveLength(20);
    expect(manifest.count).toBe(100);
    for (const th of THEMES) for (const id of SOUND_IDS) expect(manifest.sounds.some((s) => s.theme === th && s.id === id), `${th}/${id}`).toBe(true);
  });
  it('every delivery MP3 and master WAV exists and is not truncated', () => {
    for (const s of manifest.sounds) {
      const mp3 = fs.readFileSync(path.join(root, 'public', s.file));
      expect(mp3.length, s.file).toBeGreaterThan(400);
      const sync = (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0) || mp3.toString('latin1', 0, 3) === 'ID3';
      expect(sync, `${s.file} MP3 header`).toBe(true);
      const wav = fs.readFileSync(path.join(root, s.master));
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
      expect(wav.readUInt32LE(24), 'sample rate').toBe(48000);
      expect(wav.readUInt16LE(22), 'mono').toBe(1);
      expect(Math.abs((wav.length - 44) / 2 - s.durationSec * 48000), 'length matches manifest').toBeLessThanOrEqual(48);
    }
  });
  it('no clipping, no sudden loud sounds: every peak at or below -6 dBFS; click sounds are quiet', () => {
    for (const s of manifest.sounds) expect(s.peakDbfs, `${s.theme}/${s.id}`).toBeLessThanOrEqual(-5.9);
    for (const s of manifest.sounds.filter((x) => x.id === 'S13' || x.id === 'S14')) expect(s.peakDbfs).toBeLessThanOrEqual(-15.9);
  });
  it('startup is about 5 s and shutdown is shorter (Q57/Q69)', () => {
    for (const s of manifest.sounds.filter((x) => x.id === 'S01')) expect(s.targetSec).toBe(5);
    for (const s of manifest.sounds.filter((x) => x.id === 'S02')) expect(s.targetSec).toBeLessThan(2);
  });
});

describe('admission (Q80/Q81)', () => {
  it('blocks the same sound inside its minimum interval', () => {
    const last = new Map<SoundId, number>([['S04', 1000]]);
    expect(admit('S04', 1000 + MIN_GAP.S04 - 1, last, [])).toBe(false);
    expect(admit('S04', 1000 + MIN_GAP.S04, last, [])).toBe(true);
  });
  it('drops UI chatter while a critical sound plays, never the critical sound', () => {
    expect(admit('S13', 0, new Map(), [{ id: 'S20', prio: PRIORITY.S20 }])).toBe(false);
    expect(admit('S09', 0, new Map(), [{ id: 'S20', prio: PRIORITY.S20 }])).toBe(true);
    expect(PRIORITY.S20).toBeGreaterThan(PRIORITY.S09);
  });
  it('no double sound: button select right after the pointer click is suppressed', () => {
    expect(admit('S03', 1050, new Map([['S13', 1000]]), [])).toBe(false);
    expect(admit('S03', 1200, new Map([['S13', 1000]]), [])).toBe(true);
  });
});
