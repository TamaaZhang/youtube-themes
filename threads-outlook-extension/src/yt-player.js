// Shows the playing YouTube video inside the mail "signature".
// YouTube's own <video> keeps playing (and making sound) in the hidden page;
// we only mirror its picture with captureStream() into a small muted <video>,
// so YouTube's player DOM is never moved or restyled.
(() => {
  'use strict';

  const ICON_PLAY = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';
  const ICON_PAUSE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2h3v12H4zM9 2h3v12H9z"/></svg>';
  const ICON_SOUND = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 6h3l4-3v10L5 10H2z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  const ICON_MUTED = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 6h3l4-3v10L5 10H2z"/><path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" stroke-width="1.4"/></svg>';

  let state = null; // { slot, videoId, mirror, orig, origSrc, timer, els, resizeObs }

  // Width the user dragged the signature video to (CSS resize writes it to
  // the inline style). Kept in this site's localStorage like the boot cache.
  const WIDTH_KEY = 'to-sig-width';

  function loadWidth() {
    try {
      const w = parseInt(localStorage.getItem(WIDTH_KEY), 10);
      return Number.isFinite(w) && w >= 160 && w <= 1600 ? w : null;
    } catch (_) {
      return null;
    }
  }

  function saveWidth(px) {
    try {
      localStorage.setItem(WIDTH_KEY, String(px));
    } catch (_) {}
  }

  function fmt(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const s = Math.floor(sec % 60);
    const m = Math.floor((sec / 60) % 60);
    const h = Math.floor(sec / 3600);
    const ss = String(s).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  function currentUrlVideoId() {
    return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
  }

  function streamAlive(video) {
    const s = video.srcObject;
    return Boolean(s) && s.getTracks().some((t) => t.readyState === 'live');
  }

  function detach() {
    if (!state) return;
    clearInterval(state.timer);
    state.resizeObs?.disconnect();
    if (state.mirror) state.mirror.srcObject = null;
    state = null;
  }

  function tick() {
    if (!state) return;
    const { slot, els } = state;
    if (!document.contains(slot)) {
      detach();
      return;
    }

    const orig = window.TO_PARSER?.getMainVideo?.() || null;
    const onThisVideo = currentUrlVideoId() === state.videoId && orig;

    if (!onThisVideo) {
      els.status.textContent = '影片載入中…';
      slot.classList.add('to-sig-waiting');
      return;
    }

    // YouTube swaps the media source per video/ad; re-capture when it changes.
    if (orig !== state.orig || orig.currentSrc !== state.origSrc || !streamAlive(state.mirror)) {
      try {
        state.mirror.srcObject = orig.captureStream();
        state.mirror.play().catch(() => {});
        state.orig = orig;
        state.origSrc = orig.currentSrc;
        slot.classList.remove('to-sig-unsupported');
      } catch (_) {
        slot.classList.add('to-sig-unsupported');
      }
    }
    slot.classList.remove('to-sig-waiting');

    const ad = window.TO_PARSER?.isAdShowing?.();
    els.play.innerHTML = orig.paused ? ICON_PLAY : ICON_PAUSE;
    els.play.title = orig.paused ? '播放' : '暫停';
    els.mute.innerHTML = orig.muted ? ICON_MUTED : ICON_SOUND;
    els.mute.title = orig.muted ? '取消靜音' : '靜音';
    const dur = orig.duration;
    els.status.textContent = ad ? '附件載入中（廣告）' : `${fmt(orig.currentTime)} / ${fmt(dur)}`;
    els.fill.style.width = Number.isFinite(dur) && dur > 0 ? `${(orig.currentTime / dur) * 100}%` : '0%';
  }

  function onControlClick(e) {
    const btn = e.target.closest('[data-sig]');
    if (!btn || !state?.orig) return;
    e.preventDefault();
    e.stopPropagation();
    const orig = state.orig;
    const kind = btn.dataset.sig;
    if (kind === 'play') {
      if (orig.paused) orig.play().catch(() => {});
      else orig.pause();
    } else if (kind === 'mute') {
      orig.muted = !orig.muted;
    } else if (kind === 'seek' && Number.isFinite(orig.duration)) {
      const r = btn.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      orig.currentTime = ratio * orig.duration;
    }
    tick();
  }

  // slot: <div class="to-sig-player" data-video-id> with .to-sig-screen and .to-sig-controls inside.
  function attach(slot) {
    if (state?.slot === slot) return;
    detach();
    const screen = slot.querySelector('.to-sig-screen');
    const controls = slot.querySelector('.to-sig-controls');
    if (!screen || !controls) return;

    const mirror = document.createElement('video');
    mirror.muted = true;
    mirror.autoplay = true;
    mirror.playsInline = true;
    mirror.setAttribute('aria-label', '附件預覽');
    screen.prepend(mirror);

    controls.innerHTML = `
      <button type="button" class="to-sig-btn" data-sig="play" title="播放">${ICON_PLAY}</button>
      <div class="to-sig-progress" data-sig="seek" role="slider" aria-label="播放進度"><div class="to-sig-progress-fill"></div></div>
      <span class="to-sig-time" aria-live="off"></span>
      <button type="button" class="to-sig-btn" data-sig="mute" title="靜音">${ICON_SOUND}</button>
    `;
    controls.addEventListener('click', onControlClick);

    const savedWidth = loadWidth();
    if (savedWidth) slot.style.width = `${savedWidth}px`;
    slot.title = '拖曳右下角可調整大小';
    // Only an inline width set by dragging is saved; max-width clamping on a
    // narrow pane doesn't touch style.width, so it never shrinks the saved size.
    const resizeObs = new ResizeObserver(() => {
      const px = parseInt(slot.style.width, 10);
      if (Number.isFinite(px) && px !== loadWidth()) saveWidth(px);
    });
    resizeObs.observe(slot);

    state = {
      slot,
      videoId: slot.dataset.videoId,
      mirror,
      orig: null,
      origSrc: '',
      timer: setInterval(tick, 500),
      resizeObs,
      els: {
        play: controls.querySelector('[data-sig="play"]'),
        mute: controls.querySelector('[data-sig="mute"]'),
        fill: controls.querySelector('.to-sig-progress-fill'),
        status: controls.querySelector('.to-sig-time')
      }
    };
    tick();
  }

  function adjustVolume(step) {
    if (!state?.orig || currentUrlVideoId() !== state.videoId) return;
    const { orig } = state;
    if (orig.muted && step < 0) return;

    const current = orig.muted ? 0 : Math.round(orig.volume * 100);
    const next = Math.max(0, Math.min(100, current + step));
    orig.volume = next / 100;
    if (next > 0) orig.muted = false;
    tick();
  }

  function pause() {
    window.TO_PARSER?.getMainVideo?.()?.pause();
  }

  window.TO_YT_PLAYER = { attach, detach, pause, adjustVolume };
})();
