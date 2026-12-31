// 音乐播放条与歌词详情页。
import * as React from 'react';
import * as Controls from 'controls';
import { Icon, TrackCover, fmtTime, MODE_LABELS, usePlayerTick } from './shared.mjs';

const h = React.createElement;

function PlayBar({ player }) {
  const state = usePlayerTick(player, true);
  const track = player.currentTrack();
  const playing = state.status === 'playing';
  const resolving = state.status === 'resolving';
  const duration = state.duration || 0;
  const [drag, setDrag] = React.useState(null);
  const dragRef = React.useRef(null);
  React.useEffect(() => { if (!state.queue.length) { dragRef.current = null; setDrag(null); } }, [state.queue.length]);
  // 音量滑杆默认收起，点喇叭图标才弹出；点到别处或按 Esc 收起。
  const [volOpen, setVolOpen] = React.useState(false);
  const volRef = React.useRef(null);
  React.useEffect(() => {
    if (!volOpen) return undefined;
    const onDown = (event) => {
      const box = volRef.current;
      if (box && !box.contains(event.target)) setVolOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [volOpen]);
  const commitDrag = () => {
    if (dragRef.current === null) return;
    const value = dragRef.current;
    dragRef.current = null; setDrag(null);
    player.seek((value / 1000) * duration);
  };
  const progressValue = drag !== null ? drag : (duration > 0 ? Math.round(Math.min(1, state.position / duration) * 1000) : 0);
  const progressFill = drag !== null ? `${(drag / 1000) * 100}%` : `${duration > 0 ? Math.min(100, (state.position / duration) * 100) : 0}%`;
  const [modeText, modeIcon] = MODE_LABELS[state.mode] ?? MODE_LABELS.list;
  const volValue = state.muted ? 0 : state.volume;
  const playTitle = playing ? '暂停' : resolving ? '正在加载音频…' : '播放';
  const switched = track && state.playbackProvider && state.playbackProvider !== track.provider
    ? state.snapshot?.sources.flatMap(source => source.providers).find(p => p.id === state.playbackProvider)
    : null;
  const artist = track ? (track.artist || '未知歌手') + (switched ? ' · 已切换至' + switched.name : '') : '选择一首歌曲开始播放';
  const nowText = track?.title ? (state.status === 'error' ? (state.error || '播放失败') : fmtTime(state.position)) : '0:00';
  return h('footer', { className: `ac-playbar${playing ? ' is-playing' : ''}${state.status === 'error' ? ' is-error' : ''}` },
    h('div', { className: 'ac-bar-left' },
      !state.lyricsOpen && h('button', {
        className: 'ac-bar-cover', type: 'button', title: track ? '打开歌词' : '暂无播放', 'aria-label': '打开歌词',
        disabled: !track, onClick: () => player.toggleLyrics(true),
      }, h(TrackCover, { track })),
      h('div', { className: 'ac-bar-meta' },
        h('div', { className: 'ac-bar-title', title: track ? track.title : '' }, track ? track.title : '暂无播放'),
        h('div', { className: 'ac-bar-artist', title: artist }, artist))),
    h('div', { className: 'ac-bar-center' },
      h('div', { className: 'ac-controls' },
        h('button', { className: 'ac-ctl', type: 'button', title: '上一首', 'aria-label': '上一首', disabled: !track, onClick: () => player.prev() }, h(Icon, { name: 'prev', size: 22 })),
        h('button', { className: `ac-ctl ac-ctl-play${resolving ? ' is-loading' : ''}`, type: 'button', title: playTitle, 'aria-label': playTitle, disabled: !track && state.status !== 'playing', onClick: () => player.togglePlay() }, resolving ? h(Controls.Spinner, { size: 24, thickness: 2.5, color: '#ffffff' }) : h(Icon, { name: playing ? 'pause' : 'play', size: 24 })),
        h('button', { className: 'ac-ctl', type: 'button', title: '下一首', 'aria-label': '下一首', disabled: !track, onClick: () => player.next() }, h(Icon, { name: 'next', size: 22 }))),
      h('div', { className: 'ac-progress-row' },
        h('span', { className: `ac-time${state.status === 'error' && track ? ' is-error-text' : ''}`, title: state.status === 'error' ? (state.error || '') : '' }, nowText),
        h('input', {
          className: 'ac-progress', type: 'range', min: 0, max: 1000, step: 1, 'aria-label': '播放进度',
          value: progressValue, disabled: !track || state.status === 'idle' || duration <= 0,
          style: { '--fill': progressFill },
          onChange: (event) => { const v = Number(event.target.value); dragRef.current = v; setDrag(v); },
          onPointerUp: commitDrag, onTouchEnd: commitDrag, onKeyUp: commitDrag, onBlur: commitDrag,
        }),
        h('span', { className: 'ac-time' }, duration > 0 ? fmtTime(duration) : '--:--'))),
    h('div', { className: 'ac-bar-right' },
      h('button', { className: `ac-ctl ac-ctl-small${state.mode !== 'list' ? ' is-on' : ''}`, type: 'button', title: `播放模式：${modeText}（点击切换）`, 'aria-label': `播放模式：${modeText}（点击切换）`, onClick: () => player.cycleMode() }, h(Icon, { name: modeIcon, size: 20 })),
      h('div', {
        className: `ac-vol${volOpen ? ' is-open' : ''}`, ref: volRef,
        onKeyDown: (event) => { if (event.key === 'Escape' && volOpen) { event.stopPropagation(); setVolOpen(false); } },
      },
        h('button', {
          className: `ac-ctl ac-ctl-small${volOpen ? ' is-lit' : ''}`, type: 'button', title: volOpen ? '收起音量' : '调节音量', 'aria-label': '调节音量',
          'aria-expanded': volOpen ? 'true' : 'false', onClick: () => setVolOpen((open) => !open),
        }, h(Icon, { name: state.muted || state.volume === 0 ? 'mute' : 'volume', size: 20 })),
        volOpen && h('div', { className: 'ac-vol-pop', role: 'group', 'aria-label': '音量调节' },
          h('span', { className: 'ac-vol-value' }, String(Math.round(volValue * 100))),
          h('input', {
            className: 'ac-volume', type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': '音量', title: `音量 ${Math.round(volValue * 100)}%`,
            value: volValue, style: { '--fill': `${volValue * 100}%` }, onChange: (event) => player.setVolume(Number(event.target.value)),
          }),
          h('button', {
            className: `ac-vol-mute${state.muted || state.volume === 0 ? ' is-muted' : ''}`, type: 'button', title: state.muted ? '取消静音' : '静音', 'aria-label': state.muted ? '取消静音' : '静音',
            onClick: () => player.toggleMute(),
          }, h(Icon, { name: state.muted || state.volume === 0 ? 'mute' : 'volume', size: 14 })))),
      h('button', {
        className: `ac-ctl ac-ctl-small ac-lyric-toggle${state.floatLyrics ? ' is-lit' : ''}`, type: 'button', disabled: !track,
        title: !track ? '暂无播放' : state.floatLyrics ? '关闭悬浮歌词' : '悬浮歌词（显示在窗口上层，可拖动）', 'aria-label': '悬浮歌词', 'aria-pressed': state.floatLyrics ? 'true' : 'false',
        onClick: () => player.toggleFloatLyrics(),
      }, '词'),
      h('button', { className: `ac-ctl ac-ctl-small${state.queueOpen ? ' is-lit' : ''}`, type: 'button', title: '播放队列', 'aria-label': '播放队列', onClick: () => player.toggleQueue() }, h(Icon, { name: 'queue', size: 20 }))),
  );
}

function LyricsOverlay({ player }) {
  const state = usePlayerTick(player, true);
  const track = player.currentTrack();
  const coverUrl = track?.cover || '';
  const playing = state.status === 'playing';
  const [coverFailed, setCoverFailed] = React.useState(false);
  React.useEffect(() => setCoverFailed(false), [coverUrl]);
  const listRef = React.useRef(null);
  const current = state.lyrics.current;
  React.useEffect(() => {
    const box = listRef.current;
    if (!box) return;
    const active = box.children[Math.max(0, current)];
    if (active && typeof active.scrollIntoView === 'function') {
      try { active.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { active.scrollIntoView(); }
    }
  }, [current, state.lyrics.lines, state.lyrics.loading, state.lyrics.error]);
  const showCover = !!coverUrl && !coverFailed;
  const lyricBgStyle = coverUrl ? { backgroundImage: `url("${coverUrl.replace(/"/g, '%22')}")` } : undefined;
  let linesNode;
  if (state.lyrics.loading) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, h(Controls.Spinner, { size: 16, color: '#ffffff' }), h('span', null, '正在加载歌词…'));
  } else if (!state.lyrics.lines.length) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, state.lyrics.error || '暂无歌词，静静听歌吧');
  } else {
    linesNode = state.lyrics.lines.map((line, index) => h('div', { key: index, className: `ac-lyric-line${index === current ? ' is-current' : ''}${index < current ? ' is-past' : ''}`, role: 'listitem', 'data-index': String(index) }, line.text));
  }
  return h('div', { className: 'ac-lyrics-overlay' },
    h('div', { className: 'ac-lyric-bg', style: lyricBgStyle }),
    h('div', { className: 'ac-lyric-content' },
      h('button', { className: 'ac-overlay-close', type: 'button', title: '关闭歌词', 'aria-label': '关闭歌词', onClick: () => player.toggleLyrics(false) }, h(Icon, { name: 'close', size: 20 })),
      h('div', { className: 'ac-lyric-left' },
        h('div', { className: `ac-lyric-disc${playing ? ' is-spinning' : ''}` },
          showCover ? h('img', { alt: '', draggable: false, decoding: 'async', referrerPolicy: 'no-referrer', src: coverUrl, onError: () => setCoverFailed(true) }) : null,
          h('span', { className: 'ac-lyric-disc-hole' })),
        h('div', { className: 'ac-lyric-title' }, track ? track.title : ''),
        h('div', { className: 'ac-lyric-artist' }, track ? (track.artist || '未知歌手') : '')),
      h('div', { className: 'ac-lyric-right' }, h('div', { className: 'ac-lyric-lines', role: 'list', ref: listRef }, linesNode))),
    h(PlayBar, { player }),
  );
}

export { PlayBar, LyricsOverlay };
