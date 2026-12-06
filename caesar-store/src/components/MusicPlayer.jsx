import { useRef, useState } from 'react';

export default function MusicPlayer() {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  const toggle = async () => {
    if (playing) {
      audio.current.pause();
      return;
    }
    setError(false);
    try {
      await audio.current.play();
    } catch {
      setError(true);
    }
  };

  return (
    <div className="music-control">
      <audio ref={audio} src="https://files.catbox.moe/2n0h0t.wav" preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setError(true); }} />
      <button type="button" className="icon-btn" onClick={toggle} aria-label={playing ? 'Jeda musik' : 'Putar musik'} aria-pressed={playing} title={playing ? 'Jeda musik' : 'Putar musik'}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
          {playing ? <path d="M9 5v14M15 5v14" /> : <path d="M8 5l11 7-11 7z" />}
        </svg>
      </button>
      {error && <span className="music-error" role="status">Musik tidak tersedia. Coba lagi.</span>}
    </div>
  );
}
