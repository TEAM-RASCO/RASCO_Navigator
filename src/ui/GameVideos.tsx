// Gameplay videos kept with the site. Nothing is downloaded until the visitor presses play (preload="none"),
// so pages stay light on phones and in data saver mode.
import { usePrefs } from '../app/prefs';
import { asset } from '../config/build';
import type { Game } from '../content/schema';
import { pickText } from '../i18n';
import { LText } from './common';

export function GameVideos({ game }: { game: Game }) {
  const { t, prefs } = usePrefs();
  const vids = game.videos ?? [];
  if (!vids.length) return null;
  return (
    <div className="game-videos">
      {vids.map((v) => {
        const alt = pickText(prefs.locale, v.alt).text;
        const mins = Math.floor(v.durationSec / 60), secs = v.durationSec % 60;
        return (
          <figure key={v.captureId} className="game-video">
            <video controls preload="none" playsInline poster={asset(v.poster)} width={v.width} height={v.height} aria-label={alt}>
              <source src={asset(v.src)} type="video/mp4" />
              <p>{alt}</p>
            </video>
            <figcaption><LText value={v.caption} /> <span className="muted small">{mins}:{String(secs).padStart(2, '0')} · {t('video.note')} · <a href={asset(v.src)} download>{t('video.download')}</a></span></figcaption>
          </figure>
        );
      })}
    </div>
  );
}
