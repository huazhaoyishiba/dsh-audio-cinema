import * as React from 'react';
import * as Controls from 'controls';
import { fmtTime as fmtClock } from '../media-time.mjs';
import { AfIcon, Poster } from './shared.mjs';

const h = React.createElement;
export function FilmStage({
  filmPlayer, playing, stageVisible, hlsLevel, videoRef, pendingMusicSwitch,
  closeStage, retryPlayback, requestMusicSwitch, confirmMusicSwitch, cancelMusicSwitch,
}) {
  const [, bumpPlayback] = React.useReducer((n) => n + 1, 0);
  const [stageMenu, setStageMenuState] = React.useState('');
  const [controlsShown, setControlsShown] = React.useState(true);
  const videoWrapRef = React.useRef(null);
  const stageMenuRef = React.useRef('');
  const stageControlsTimerRef = React.useRef(null);
  const stageControlRef = React.useRef({});
  const sessionKey = playing && playing.session
    ? `${playing.lineIndex}:${playing.episodeIndex}:${playing.session.url || ''}`
    : '';
  React.useEffect(() => {
    if (!sessionKey) return;
    stageMenuRef.current = '';
    setStageMenuState('');
  }, [sessionKey]);

  // ── zyfun 风格自定义播放控制（快进/快退、清晰度/线路、倍速、音量、全屏）──
  const setStageMenu = (next) => {
    const value = next || '';
    stageMenuRef.current = value;
    setStageMenuState(value);
  };
  const stageShowControls = () => {
    setControlsShown(true);
    if (stageControlsTimerRef.current) clearTimeout(stageControlsTimerRef.current);
    stageControlsTimerRef.current = setTimeout(() => {
      stageControlsTimerRef.current = null;
      setControlsShown(false);
    }, 3000);
  };
  const stageVideo = videoRef.current;
  const stagePaused = !stageVideo || stageVideo.paused;
  const stageTime = stageVideo && Number.isFinite(stageVideo.currentTime) ? stageVideo.currentTime : 0;
  const stageDuration = stageVideo && Number.isFinite(stageVideo.duration) && stageVideo.duration > 0 ? stageVideo.duration : 0;
  const stageVolume = stageVideo && Number.isFinite(stageVideo.volume) ? stageVideo.volume : 1;
  const stageMuted = !!(stageVideo && stageVideo.muted);
  const stageRate = stageVideo && Number.isFinite(stageVideo.playbackRate) ? stageVideo.playbackRate : 1;
  const stageLines = playing && playing.detail && Array.isArray(playing.detail.lines) ? playing.detail.lines : [];
  const hlsLevels = filmPlayer.getHlsLevels();
  const stageControlsVisible = controlsShown || stagePaused || !!stageMenu
    || !!(playing && (playing.loading || playing.error || playing.autoplayBlocked));
  const stageProgress = stageDuration > 0 ? Math.min(100, (stageTime / stageDuration) * 100) : 0;
  const stageLevelLabel = (level, index) => {
    if (level && level.height) return `${level.height}P`;
    if (level && level.width) return `${level.width}宽`;
    return `清晰度${index + 1}`;
  };
  const stageQualityLabel = hlsLevel >= 0 && hlsLevels[hlsLevel]
    ? stageLevelLabel(hlsLevels[hlsLevel], hlsLevel)
    : (hlsLevels.length > 1 ? '自动' : ((playing && playing.lineName) || '清晰度'));
  const stageFullscreen = typeof document !== 'undefined' && !!document.fullscreenElement;

  const toggleStagePlay = () => {
    const p = filmPlayer.getState().playing;
    if (!videoRef.current || !p) return;
    if (p.error) { retryPlayback(); return; }
    filmPlayer.togglePlay();
    stageShowControls();
  };
  const seekStageBy = (delta) => {
    filmPlayer.seekBy(delta);
    stageShowControls();
  };
  const setStageProgress = (fraction) => {
    filmPlayer.seekFraction(fraction);
  };
  const toggleStageMute = () => {
    filmPlayer.toggleMute();
  };
  const changeStageVolume = (value) => {
    filmPlayer.setVolume(value);
  };
  const changeStageRate = (rate) => {
    filmPlayer.setRate(rate);
    setStageMenu('');
  };
  const toggleStageFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch { /* 忽略 */ } return; }
    const el = videoWrapRef.current;
    if (el && typeof el.requestFullscreen === 'function') el.requestFullscreen().catch(() => {});
  };
  const selectStageLine = (lineIndex) => {
    const p = filmPlayer.getState().playing;
    if (!p) return;
    setStageMenu('');
    if (lineIndex === p.lineIndex) return;
    filmPlayer.switchLine(lineIndex);
  };
  const selectHlsLevel = (index) => {
    filmPlayer.selectLevel(index);
    setStageMenu('');
  };
  stageControlRef.current = { toggle: toggleStagePlay, seekBy: seekStageBy, fullscreen: toggleStageFullscreen, mute: toggleStageMute };

  React.useEffect(() => {
    if (!stageVisible) {
      if (stageControlsTimerRef.current) { clearTimeout(stageControlsTimerRef.current); stageControlsTimerRef.current = null; }
      return undefined;
    }
    setControlsShown(true);
    if (stageControlsTimerRef.current) clearTimeout(stageControlsTimerRef.current);
    stageControlsTimerRef.current = setTimeout(() => {
      stageControlsTimerRef.current = null;
      setControlsShown(false);
    }, 3200);
    return () => {
      if (stageControlsTimerRef.current) { clearTimeout(stageControlsTimerRef.current); stageControlsTimerRef.current = null; }
    };
  }, [stageVisible, playing && playing.episodeIndex, playing && playing.lineIndex]);

  React.useEffect(() => {
    if (!stageVisible || pendingMusicSwitch) return undefined;
    const onKey = (event) => {
      const target = event.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        stageControlRef.current.toggle?.();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stageControlRef.current.seekBy?.(-10);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stageControlRef.current.seekBy?.(10);
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        stageControlRef.current.fullscreen?.();
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        stageControlRef.current.mute?.();
      } else if (event.key === 'Escape') {
        if (stageMenuRef.current) {
          event.preventDefault();
          stageMenuRef.current = '';
          setStageMenuState('');
        } else {
          closeStage();
        }
      }
    };
    const onFullscreenChange = () => bumpPlayback();
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [stageVisible, closeStage, pendingMusicSwitch]);

  let overlay = null;
  if (stageVisible && playing) {
    if (playing.loading) {
      overlay = h('div', { className: 'af-stage-overlay' }, h(Controls.Spinner, { size: 34, thickness: 3, color: 'var(--af-accent-bright)' }), h('div', { className: 'af-stage-tip' }, '正在解析播放地址…'));
    } else if (playing.error) {
      overlay = h('div', { className: 'af-stage-overlay is-solid' },
        h('div', { className: 'af-stage-error-icon' }, h(AfIcon, { name: 'info', size: 30 })),
        h('div', { className: 'af-stage-error-title' }, '播放没有成功'),
        h('div', { className: 'af-stage-error-text' }, playing.error),
        h('div', { className: 'af-stage-error-actions' },
          h('button', { className: 'af-btn is-primary', type: 'button', onClick: () => retryPlayback() }, h(AfIcon, { name: 'refresh', size: 16 }), h('span', null, '重试')),
          h('button', { className: 'af-btn is-ghost', type: 'button', onClick: () => closeStage() }, h('span', null, '收起'))));
    } else if (playing.autoplayBlocked) {
      overlay = h('div', { className: 'af-stage-overlay is-soft' },
        h('button', { className: 'af-bigplay', type: 'button', title: '点击播放', 'aria-label': '点击播放', onClick: () => {
          filmPlayer.clearAutoplayBlocked();
          filmPlayer.resumePlayback();
        } }, h(AfIcon, { name: 'play', size: 34 })));
    }
  }

  return h('div', { className: 'af-stage', hidden: !stageVisible, role: 'dialog', 'aria-label': '影视播放器' },
      h('div', { className: 'af-stage-head' },
        h('button', { className: 'af-icon-btn af-stage-close', type: 'button', title: '收起播放器', 'aria-label': '收起播放器', onClick: () => closeStage() }, h(AfIcon, { name: 'back', size: 20 })),
        h('div', { className: 'af-stage-meta' },
          h('strong', { className: 'af-stage-title' }, (playing && playing.detail && playing.detail.name) || (stageVisible ? '正在播放' : '')),
          h('span', { className: 'af-stage-sub' }, playing ? [playing.lineName, playing.episodeName].filter(Boolean).join(' · ') : '')),
        h('button', {
          className: 'af-btn is-ghost is-sm af-stage-switch', type: 'button', title: '切换到音乐', 'aria-label': '切换到音乐',
          'data-switch-to': 'music', onClick: requestMusicSwitch,
        }, h(AfIcon, { name: 'music', size: 15 }), h('span', null, '音乐'))),
      h('div', {
        className: `af-video-wrap${stageControlsVisible ? ' show-controls' : ''}`,
        ref: videoWrapRef,
        onPointerMove: () => { if (stageVisible) stageShowControls(); },
      },
        h('video', {
          ref: videoRef, className: 'af-video', controls: false, playsInline: true, preload: 'metadata', 'aria-label': '影视播放器',
          onClick: () => toggleStagePlay(), onDoubleClick: () => toggleStageFullscreen(),
        }),
        overlay,
        h(Controls.ConfirmDialog, {
          open: pendingMusicSwitch, title: '切换到音乐？', message: '当前视频将停止播放，观看进度会保留。',
          media: pendingMusicSwitch && playing && {
            name: playing.detail?.name || '当前视频', subtitle: playing.episodeName,
            artwork: h(Poster, { url: playing.detail?.poster }),
          },
          confirmText: '停止并切换', cancelText: '继续观看',
          onConfirm: confirmMusicSwitch, onCancel: cancelMusicSwitch,
        }),
        stageVisible && !(playing && playing.error)
          ? h('div', { className: `af-qcontrols${stageControlsVisible ? ' is-visible' : ''}`, role: 'group', 'aria-label': '播放控制', onPointerDown: (event) => { event.stopPropagation(); stageShowControls(); } },
            h('div', { className: 'af-q-progress-row' },
              h('input', {
                className: 'af-q-progress', type: 'range', min: 0, max: 1000, step: 1,
                value: stageDuration > 0 ? Math.round(Math.min(1, stageTime / stageDuration) * 1000) : 0,
                disabled: stageDuration <= 0, 'aria-label': '播放进度', style: { '--af-fill': `${stageProgress}%` },
                onChange: (event) => setStageProgress(Number(event.target.value) / 1000),
              })),
            h('div', { className: 'af-q-bar' },
              h('div', { className: 'af-q-left' },
                h('button', { className: 'af-q-btn af-q-play', type: 'button', title: stagePaused ? '播放' : '暂停', 'aria-label': stagePaused ? '播放' : '暂停', onClick: () => toggleStagePlay() }, h(AfIcon, { name: stagePaused ? 'play' : 'pause', size: 20 })),
                h('button', { className: 'af-q-btn', type: 'button', title: '上一集', 'aria-label': '上一集', disabled: !playing || playing.episodeIndex <= 0, onClick: () => { const p = filmPlayer.getState().playing; if (p && p.episodeIndex > 0) filmPlayer.playEpisode(p.lineIndex, p.episodeIndex - 1, p.detail); } }, h(AfIcon, { name: 'prev', size: 17 })),
                h('button', { className: 'af-q-btn af-q-skip', type: 'button', title: '快退 10 秒（←）', 'aria-label': '快退 10 秒', onClick: () => seekStageBy(-10) }, h(AfIcon, { name: 'rewind', size: 17 }), h('span', null, '10s')),
                h('button', { className: 'af-q-btn af-q-skip', type: 'button', title: '快进 10 秒（→）', 'aria-label': '快进 10 秒', onClick: () => seekStageBy(10) }, h(AfIcon, { name: 'forward', size: 17 }), h('span', null, '10s')),
                h('button', { className: 'af-q-btn', type: 'button', title: '下一集', 'aria-label': '下一集', disabled: !playing || !playing.detail || playing.episodeIndex + 1 >= ((playing.detail.lines[playing.lineIndex] || {}).episodes || []).length, onClick: () => { const p = filmPlayer.getState().playing; const eps = p && p.detail && p.detail.lines[p.lineIndex] ? p.detail.lines[p.lineIndex].episodes || [] : []; if (p && p.episodeIndex + 1 < eps.length) filmPlayer.playEpisode(p.lineIndex, p.episodeIndex + 1, p.detail); } }, h(AfIcon, { name: 'next', size: 17 })),
                h('span', { className: 'af-q-time' }, `${fmtClock(stageTime)} / ${stageDuration > 0 ? fmtClock(stageDuration) : '--:--'}`)),
              h('div', { className: 'af-q-right' },
                h('div', { className: 'af-q-menu-wrap' },
                  h('button', { className: 'af-q-text-btn', type: 'button', title: '清晰度 / 线路', 'aria-label': '清晰度 / 线路', onClick: () => setStageMenu(stageMenu === 'quality' ? '' : 'quality') }, h('span', null, stageQualityLabel), h(AfIcon, { name: 'chevronDown', size: 14 })),
                  stageMenu === 'quality'
                    ? h('div', { className: 'af-q-menu', role: 'menu' },
                      hlsLevels.length > 1 ? h('div', { className: 'af-q-menu-title' }, '清晰度') : null,
                      hlsLevels.length > 1 ? h('button', { type: 'button', className: `af-q-menu-item${hlsLevel < 0 ? ' is-active' : ''}`, onClick: () => selectHlsLevel(-1) }, h('span', null, '自动'), hlsLevel < 0 ? h('span', { className: 'af-q-check' }, '✓') : null) : null,
                      hlsLevels.length > 1 ? hlsLevels.map((level, index) => h('button', { key: `lv-${index}`, type: 'button', className: `af-q-menu-item${hlsLevel === index ? ' is-active' : ''}`, onClick: () => selectHlsLevel(index) }, h('span', null, stageLevelLabel(level, index)), hlsLevel === index ? h('span', { className: 'af-q-check' }, '✓') : null)) : null,
                      stageLines.length ? h('div', { className: 'af-q-menu-title' }, '线路') : null,
                      stageLines.map((line, index) => h('button', { key: `ln-${index}`, type: 'button', className: `af-q-menu-item${playing && playing.lineIndex === index ? ' is-active' : ''}`, title: line.name || `线路${index + 1}`, onClick: () => selectStageLine(index) }, h('span', null, (line.name || `线路${index + 1}`).slice(0, 40)), playing && playing.lineIndex === index ? h('span', { className: 'af-q-check' }, '✓') : null)))
                    : null),
                h('div', { className: 'af-q-menu-wrap' },
                  h('button', { className: 'af-q-text-btn', type: 'button', title: '倍速', 'aria-label': `倍速 ${stageRate}x`, onClick: () => setStageMenu(stageMenu === 'speed' ? '' : 'speed') }, `${Number(stageRate.toFixed(2))}x`),
                  stageMenu === 'speed'
                    ? h('div', { className: 'af-q-menu', role: 'menu' },
                      h('div', { className: 'af-q-menu-title' }, '倍速'),
                      [0.75, 1, 1.25, 1.5, 2].map((rate) => h('button', { key: rate, type: 'button', className: `af-q-menu-item${Math.abs(stageRate - rate) < 0.01 ? ' is-active' : ''}`, onClick: () => changeStageRate(rate) }, h('span', null, `${rate}x`), Math.abs(stageRate - rate) < 0.01 ? h('span', { className: 'af-q-check' }, '✓') : null)))
                    : null),
                h('button', { className: 'af-q-btn', type: 'button', title: stageMuted ? '取消静音（M）' : '静音（M）', 'aria-label': stageMuted ? '取消静音' : '静音', onClick: () => toggleStageMute() }, h(AfIcon, { name: stageMuted || stageVolume === 0 ? 'mute' : 'volume', size: 18 })),
                h('input', { className: 'af-q-volume', type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': '音量', value: stageMuted ? 0 : stageVolume, style: { '--af-fill': `${(stageMuted ? 0 : stageVolume) * 100}%` }, onChange: (event) => changeStageVolume(Number(event.target.value)) }),
                h('button', { className: 'af-q-btn', type: 'button', title: stageFullscreen ? '退出全屏' : '全屏（F）', 'aria-label': stageFullscreen ? '退出全屏' : '全屏', onClick: () => toggleStageFullscreen() }, h(AfIcon, { name: stageFullscreen ? 'exitFullscreen' : 'fullscreen', size: 18 })))))
          : null));
}
