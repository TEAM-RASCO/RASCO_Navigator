#!/usr/bin/env python3
"""RASCO Sound System (RSS) generator — REV.03 Q63-Q97.

Creates the 20 base sounds x 5 themes = 100 ORIGINAL sounds entirely by program synthesis (Q70: numpy additive / FM /
Karplus-Strong / filtered-noise synthesis). No samples, no recordings, no third-party or OS sounds are used, so TEAM
RASCO holds all rights to the output. Everything is deterministic (fixed random seeds): running this script again
reproduces the same files.

Outputs
  sound-src/<theme>/<SID>.wav       original master, 48 kHz / 16-bit / mono (Q312)
  public/sound/<theme>/<SID>.mp3    delivery file (MP3 128 kbps, made with ffmpeg/libmp3lame)
  src/app/soundManifest.json        manifest: theme, S-ID, file, duration, peak, rights, generator (PHASE 03)

Usage: python3 scripts/sound/generate.py   (needs numpy and ffmpeg)
"""
import hashlib, json, os, subprocess, sys, wave
import numpy as np

SR = 48000
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
THEMES = ['navigator-blue', 'emerald', 'professional', 'almaz-heritage', 'argent-crimson']

# S-ID table (03_SOUND.md): id, name, target length (s), target peak dBFS (quiet UI sounds, louder alerts)
SOUNDS = [
    ('S01', 'startup', 5.0, -6), ('S02', 'shutdown', 1.8, -8), ('S03', 'select', 0.08, -14), ('S04', 'navigate', 0.25, -12),
    ('S05', 'panel-open', 0.18, -13), ('S06', 'panel-close', 0.15, -13), ('S07', 'notify', 0.8, -9), ('S08', 'success', 0.6, -10),
    ('S09', 'error', 0.4, -9), ('S10', 'game-launch', 1.5, -8), ('S11', 'theme-change', 1.0, -9), ('S12', 'update-done', 1.2, -9),
    ('S13', 'left-click', 0.06, -16), ('S14', 'right-click', 0.08, -16), ('S15', 'window-open', 0.3, -12), ('S16', 'window-close', 0.2, -12),
    ('S17', 'tab-switch', 0.1, -14), ('S18', 'disconnected', 0.7, -9), ('S19', 'reconnected', 0.8, -9), ('S20', 'critical-alert', 1.3, -6),
]

def hz(n):  # MIDI note -> Hz
    return 440.0 * 2 ** ((n - 69) / 12)

def env(n, a=0.004, r=None, curve=6.0):
    """attack + exponential decay envelope over n samples"""
    t = np.arange(n) / SR
    e = np.exp(-curve * t / max(t[-1], 1e-3)) if n > 1 else np.ones(n)
    na = max(1, int(a * SR))
    e[:na] *= np.linspace(0, 1, na)
    if r:
        nr = min(n, int(r * SR)); e[-nr:] *= np.linspace(1, 0, nr)
    return e

def partials(f, dur, ratios, amps, decay=6.0, a=0.003):
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for k, (r, g) in enumerate(zip(ratios, amps)):
        out += g * np.sin(2 * np.pi * f * r * t) * np.exp(-decay * (1 + 0.6 * k) * t)
    return out * env(n, a=a, curve=0.01)

def fm(f, dur, ratio=1.0, index=2.5, decay=5.0):
    n = int(dur * SR); t = np.arange(n) / SR
    idx = index * np.exp(-decay * 1.5 * t)
    return np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * ratio * t)) * np.exp(-decay * t) * env(n, curve=0.01)

def pluck(f, dur, seed=1, bright=0.5):
    rng = np.random.default_rng(seed)
    n = int(dur * SR); p = max(2, int(SR / f))
    buf = rng.uniform(-1, 1, p); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = bright * buf[i % p] + (1 - bright) * 0.5 * (buf[i % p] + buf[(i + 1) % p]) * 0.996
    return out * env(n, a=0.001, curve=0.01)

def saw(f, dur, detune=0.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = 2 * ((f * (1 + detune) * t) % 1) - 1
    return s

def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR); y = np.zeros_like(x); acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc; y[i] = acc
    return y

def noise(dur, seed, color=0.0):
    rng = np.random.default_rng(seed); x = rng.standard_normal(int(dur * SR))
    return lowpass(x, color) if color else x

def bandnoise(dur, seed, lo, hi):
    x = noise(dur, seed); X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))

def reverb(x, seconds, wet, seed=7, bright=6000):
    """FFT convolution with a synthetic exponentially decaying noise impulse response (theme-specific room, Q72)"""
    if wet <= 0 or seconds <= 0: return x
    n = int(seconds * SR); rng = np.random.default_rng(seed)
    ir = rng.standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    ir = lowpass(ir, bright); ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    m = len(x) + n - 1; L = 1 << (m - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, L) * np.fft.rfft(ir, L), L)[:m]
    return np.concatenate([x, np.zeros(n - 1)]) * (1 - wet) + y * wet

def place(dst, src, at):
    i = int(at * SR); j = min(len(dst), i + len(src)); dst[i:j] += src[:j - i]; return dst

# ---- theme instruments (Q71) ----
class Theme:
    room = (1.0, 0.2); bright = 6000
    def tone(self, note, dur, vel=1.0): raise NotImplementedError
    def tick(self, dur, seed): raise NotImplementedError
    def pad(self, note, dur): raise NotImplementedError

class Blue(Theme):  # 2000-03: water drops, glass, electric piano, synth
    room = (1.3, 0.22); bright = 7000
    def tone(self, note, dur, vel=1.0):
        f = hz(note); return vel * (0.75 * fm(f, dur, 1.0, 2.2, 3.5) + 0.25 * partials(f * 2, dur, [1, 2.76, 5.4], [0.6, 0.25, 0.1], 9))
    def tick(self, dur, seed):  # water drop: fast upward sine sweep
        n = int(dur * SR); t = np.arange(n) / SR; f = 900 + 2600 * (t / max(t[-1], 1e-3)) ** 0.6
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, a=0.001, curve=5)
    def pad(self, note, dur):
        return 0.5 * lowpass(saw(hz(note), dur, 0.003) + saw(hz(note), dur, -0.003), 1800) * env(int(dur * SR), a=0.6, curve=1.5, r=0.4)

class Emerald(Theme):  # 2005-09: xylophone, harp, wind, bells
    room = (1.7, 0.25); bright = 5000
    def tone(self, note, dur, vel=1.0):
        f = hz(note); return vel * (0.6 * partials(f, dur, [1, 3.93, 9.0], [1, 0.3, 0.08], 7) + 0.4 * pluck(f, dur, seed=note, bright=0.3))
    def tick(self, dur, seed):
        return partials(1568, dur, [1, 3.93], [1, 0.25], 40)
    def pad(self, note, dur):
        wind = bandnoise(dur, 11, hz(note) * 2, hz(note) * 6) * 0.25
        bell = partials(hz(note), dur, [1, 2.0, 2.4, 3.0, 4.5], [0.5, 0.3, 0.2, 0.12, 0.08], 1.2)
        return (wind + bell) * env(int(dur * SR), a=0.5, curve=1.2, r=0.3)

class Professional(Theme):  # 2003-08: precision machinery, metal, short signals
    room = (0.35, 0.1); bright = 9000
    def tone(self, note, dur, vel=1.0):
        f = hz(note); n = int(dur * SR); t = np.arange(n) / SR
        sq = np.sign(np.sin(2 * np.pi * f * t)) * 0.35 + np.sin(2 * np.pi * f * t) * 0.65
        return vel * lowpass(sq, 5000) * np.exp(-9 * t) * env(n, a=0.001, curve=0.01)
    def tick(self, dur, seed):
        n = int(dur * SR); return (bandnoise(dur, seed, 3000, 9000) * 0.6 + np.sin(2 * np.pi * 4200 * np.arange(n) / SR) * 0.4) * env(n, a=0.0005, curve=14)
    def pad(self, note, dur):
        n = int(dur * SR); t = np.arange(n) / SR
        return np.sin(2 * np.pi * hz(note) * t) * (0.5 + 0.5 * (np.sin(2 * np.pi * 8 * t) > 0)) * env(n, a=0.05, curve=2, r=0.2) * 0.5

class Almaz(Theme):  # historic: brass bells, strings, wood, paper
    room = (1.5, 0.24); bright = 4200
    def tone(self, note, dur, vel=1.0):
        f = hz(note)
        bell = partials(f, dur, [0.5, 1, 1.19, 1.56, 2.0, 2.51], [0.35, 1, 0.45, 0.3, 0.25, 0.12], 3.2)
        strings = lowpass(saw(f, dur, 0.002), 2200) * env(int(dur * SR), a=0.04, curve=4) * 0.35
        return vel * (0.7 * bell + strings)
    def tick(self, dur, seed):  # wood knock
        n = int(dur * SR); t = np.arange(n) / SR
        return (np.sin(2 * np.pi * 520 * t) * 0.7 + bandnoise(dur, seed, 400, 2500) * 0.5) * np.exp(-60 * t)
    def pad(self, note, dur):
        return 0.6 * lowpass(saw(hz(note), dur, 0.004) + saw(hz(note) * 1.5, dur, -0.003) * 0.6, 1500) * env(int(dur * SR), a=0.7, curve=1.2, r=0.4)

class Argent(Theme):  # Y2K: silver bells, crystal, celesta, transparent synth
    room = (2.3, 0.3); bright = 11000
    def tone(self, note, dur, vel=1.0):
        f = hz(note)
        crystal = partials(f, dur, [1, 2.32, 4.25, 6.63], [1, 0.42, 0.22, 0.1], 2.6)
        celesta = partials(f * 2, dur, [1, 4], [0.5, 0.12], 6)
        return vel * (0.65 * crystal + 0.35 * celesta)
    def tick(self, dur, seed):  # tiny silver bell
        return partials(3136, dur, [1, 2.32, 4.25], [1, 0.4, 0.2], 30)
    def pad(self, note, dur):
        n = int(dur * SR)
        s = sum(lowpass(saw(hz(note) * m, dur, d), 3200) for m, d in [(1, 0.004), (1, -0.004), (2, 0.002)])
        return 0.35 * s * env(n, a=0.8, curve=1.0, r=0.5)

INSTR = {'navigator-blue': Blue(), 'emerald': Emerald(), 'professional': Professional(), 'almaz-heritage': Almaz(), 'argent-crimson': Argent()}

# RASCO brand motif (Q65/Q67): one melody for all themes, different timbre. MIDI notes, start time (s), length (s).
MOTIF = [(67, 0.00, 0.9), (72, 0.42, 0.9), (76, 0.84, 1.0), (83, 1.30, 1.4), (81, 2.05, 0.9), (79, 2.45, 2.2)]
MOTIF_CHORD = [(48, 0.0, 4.6), (55, 0.0, 4.6), (64, 1.3, 3.3)]

def build(theme, sid, length):
    I = INSTR[theme]; L = int(length * SR); x = np.zeros(L)
    T = lambda n, d, v=1.0: I.tone(n, d, v)
    if sid == 'S01':  # startup, ~5 s, synced with the video (Q68); electronic + orchestral (Q66)
        for n, at, d in MOTIF: place(x, T(n, d, 0.9), at)
        for n, at, d in MOTIF_CHORD: place(x, I.pad(n, d) * 0.55, at)
        place(x, I.tick(0.05, 3) * 0.4, 0.0)
    elif sid == 'S02':  # shutdown = short rearrangement of the startup motif (Q69)
        for (n, at, d), k in zip(reversed(MOTIF[:4]), range(4)): place(x, T(n - 12 * (k == 3), 0.6, 0.85), k * 0.28)
        place(x, I.pad(48, 1.5) * 0.4, 0.1)
    elif sid == 'S03': place(x, I.tick(length, 5), 0)
    elif sid == 'S04': place(x, T(79, 0.12, 0.7), 0); place(x, T(84, 0.13, 0.7), 0.09)
    elif sid == 'S05': place(x, T(72, 0.1, 0.6), 0); place(x, T(79, 0.1, 0.6), 0.06)
    elif sid == 'S06': place(x, T(79, 0.08, 0.6), 0); place(x, T(72, 0.09, 0.6), 0.05)
    elif sid == 'S07': place(x, T(84, 0.5, 0.8), 0); place(x, T(88, 0.5, 0.7), 0.18)
    elif sid == 'S08': [place(x, T(n, 0.35, 0.8), i * 0.1) for i, n in enumerate([72, 76, 79])]
    elif sid == 'S09': place(x, T(62, 0.25, 0.9), 0); place(x, T(61, 0.25, 0.9), 0.14)
    elif sid == 'S10':
        for i, n in enumerate([67, 71, 74, 79, 83]): place(x, T(n, 0.5, 0.8), i * 0.12)
        place(x, I.pad(55, 1.3) * 0.5, 0.0)
    elif sid == 'S11':  # theme change: rising sweep of the motif head
        for i, (n, _, _) in enumerate(MOTIF[:4]): place(x, T(n + 12, 0.45, 0.7), i * 0.11)
        place(x, I.tick(0.08, 9) * 0.5, 0.5)
    elif sid == 'S12': [place(x, T(n, 0.6, 0.8), i * 0.14) for i, n in enumerate([72, 79, 84, 88])]
    elif sid == 'S13': place(x, I.tick(length, 13), 0)
    elif sid == 'S14': place(x, I.tick(length, 14) * 0.8, 0); place(x, T(55, length, 0.25), 0)  # lower, distinct from left
    elif sid == 'S15': place(x, T(76, 0.15, 0.6), 0); place(x, T(83, 0.15, 0.6), 0.08)
    elif sid == 'S16': place(x, T(83, 0.1, 0.6), 0); place(x, T(76, 0.1, 0.6), 0.06)
    elif sid == 'S17': place(x, I.tick(0.05, 17) * 0.7, 0); place(x, T(88, 0.06, 0.4), 0.02)
    elif sid == 'S18': [place(x, T(n, 0.35, 0.85), i * 0.16) for i, n in enumerate([76, 72, 67])]
    elif sid == 'S19': [place(x, T(n, 0.4, 0.85), i * 0.15) for i, n in enumerate([67, 72, 76, 79])]
    elif sid == 'S20':  # dedicated critical / incident alert (Q82)
        for k in range(3): place(x, T(81, 0.22, 1.0), k * 0.32); place(x, T(75, 0.22, 0.8), k * 0.32 + 0.11)
    return x

def finish(x, length, peak_db, theme, short):
    secs, wet = INSTR[theme].room
    if short: secs, wet = min(secs, 0.4), wet * 0.4
    y = reverb(x, secs, wet, bright=INSTR[theme].bright)
    keep = int((length + (0.25 if not short else 0.05)) * SR)  # brief natural tail
    y = y[:keep]
    fade = min(len(y), int(0.03 * SR)); y[-fade:] *= np.linspace(1, 0, fade)
    y -= np.mean(y)
    target = 10 ** (peak_db / 20)
    y = y / (np.max(np.abs(y)) + 1e-12) * target  # peak normalised; never louder than the S-ID ceiling
    return y

def write_wav(path, y):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = np.clip(np.round(y * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def main():
    entries = []
    for theme in THEMES:
        for sid, name, length, peak in SOUNDS:
            x = build(theme, sid, length)
            y = finish(x, length, peak, theme, short=length < 0.3)
            wav = os.path.join(ROOT, 'sound-src', theme, f'{sid}.wav')
            mp3 = os.path.join(ROOT, 'public', 'sound', theme, f'{sid}.mp3')
            write_wav(wav, y)
            os.makedirs(os.path.dirname(mp3), exist_ok=True)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', mp3], check=True)
            entries.append({
                'theme': theme, 'id': sid, 'name': name, 'file': f'/sound/{theme}/{sid}.mp3', 'master': f'sound-src/{theme}/{sid}.wav',
                'targetSec': length, 'durationSec': round(len(y) / SR, 3), 'peakDbfs': round(20 * np.log10(np.max(np.abs(y)) + 1e-12), 2),
                'wavSha256': hashlib.sha256(open(wav, 'rb').read()).hexdigest(),
            })
            print(theme, sid, f'{len(y) / SR:.2f}s', file=sys.stderr)
    manifest = {
        'system': 'RASCO Sound System (RSS)', 'count': len(entries),
        'rights': 'Original program-synthesised sounds generated by scripts/sound/generate.py for TEAM RASCO. No samples, recordings, OS or third-party sounds are used.',
        'generator': 'scripts/sound/generate.py (numpy synthesis, deterministic seeds) -> WAV 48 kHz/16-bit mono -> MP3 128 kbps (ffmpeg libmp3lame)',
        'sounds': entries,
    }
    with open(os.path.join(ROOT, 'src', 'app', 'soundManifest.json'), 'w') as f:
        json.dump(manifest, f, indent=1); f.write('\n')

if __name__ == '__main__':
    main()
