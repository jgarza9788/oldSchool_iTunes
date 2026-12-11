/** Large artwork (or the visualizer) beside the Up Next list. */
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatTime, type Track } from '../core';
import { memo } from './memo';
import { audioPlaying, audioSpectrum, jumpTo, newPlaylist, player, removeFromQueue, togglePlay } from './state';
import { Art, Icon, LikeButton } from './ui';

const QueueRow = memo(function QueueRow({ q, i, current, past }: { q: Track; i: number; current: boolean; past: boolean }): JSX.Element {
  return (
    <li class={current ? 'cur' : past ? 'past' : ''}>
      <button class="q-main" onClick={() => (current ? togglePlay() : jumpTo(i))}>
        <span class="q-title">
          {current && <Icon name="volume" size={12} />}
          {q.title}
        </span>
        <span class="q-sub">{q.artist}</span>
      </button>
      <span class="q-time">{formatTime(q.durationSec)}</span>
      <button class="q-x" title="Remove" disabled={current} onClick={() => removeFromQueue(i)}>
        <Icon name="close" size={12} />
      </button>
    </li>
  );
});

export function NowPlaying(): JSX.Element {
  const [visuals, setVisuals] = useState(false);
  const t = player.track.value;
  const idx = player.index.value;
  const queue = player.queue.value;
  const box = useRef<HTMLElement>(null);

  // Keep the playing row in view as the queue advances.
  useEffect(() => {
    const list = box.current;
    const row = list?.querySelector<HTMLElement>('li.cur');
    if (row && list) list.scrollTo({ top: row.offsetTop - (list.clientHeight - row.clientHeight) / 2, behavior: 'smooth' });
  }, [idx, t?.id]);

  if (!t) {
    return (
      <div class="welcome">
        <h1>Nothing Playing</h1>
        <p>Double-click a song to start.</p>
      </div>
    );
  }

  return (
    <div class="np">
      <div class="np-stage">
        {visuals ? <Visualizer /> : <Art src={t.src} id={t.imageId} label={t.album || t.title} size={700} class="np-art" key={t.imageId ?? t.id} />}
        <div class="np-title">
          <strong>{t.title}</strong>
          <span>
            {t.artist}
            {t.album && ` — ${t.album}`}
          </span>
        </div>
        <div class="np-actions">
          <LikeButton track={t} size={18} />
          <button class="btn" aria-pressed={visuals} onClick={() => setVisuals(!visuals)}>
            {visuals ? 'Show Artwork' : 'Visualizer'}
          </button>
          <button class="btn" onClick={() => (newPlaylist.value = { src: t.src, tracks: player.queue.peek() })}>
            Save as Playlist…
          </button>
        </div>
      </div>
      <aside class="np-queue" ref={box}>
        <h3>Up Next</h3>
        <ol>
          {queue.map((q, i) => (
            <QueueRow key={`${q.id}-${i}`} q={q} i={i} current={i === idx} past={i < idx} />
          ))}
        </ol>
      </aside>
    </div>
  );
}

/** Ribbons of light that swell with the music. Demo songs are silent, so a gentle idle motion keeps it alive. */
function Visualizer(): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const level = new Float32Array(6);
    let raf = 0;
    let time = 0;

    const draw = (): void => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const bars = audioSpectrum(48);
      const playing = audioPlaying() || player.playing.peek();
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgba(0,0,0,0.18)'; // leave fading trails
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      for (let band = 0; band < level.length; band++) {
        let sum = 0;
        for (let i = 0; i < 8; i++) sum += bars[band * 8 + i] ?? 0;
        const idle = playing ? 0.25 + 0.15 * Math.sin(time * 1.7 + band) : 0.06;
        level[band] = (level[band] as number) * 0.8 + Math.max(sum / 8, idle) * 0.2;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const edge = Math.sin((x / w) * Math.PI); // pinned at both sides
          const y = h / 2 + Math.sin(x / (40 + band * 18) + time * (1 + band * 0.35)) * edge * (level[band] as number) * h * 0.42;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.strokeStyle = `hsl(${(time * 14 + band * 52) % 360} 90% 60% / 0.8)`;
        g.lineWidth = 2;
        g.stroke();
      }
      time += 0.03;
      if (!still) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} class="np-viz" aria-label="Visualizer" />;
}
