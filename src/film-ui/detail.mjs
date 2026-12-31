import * as React from 'react';
import { AfIcon, Poster, StateBlock, EmptyState, ErrorState } from './shared.mjs';

const h = React.createElement;

function Summary({ text }) {
  const ref = React.useRef(null);
  const [expanded, setExpanded] = React.useState(false);
  const [long, setLong] = React.useState(false);
  React.useLayoutEffect(() => {
    const node = ref.current;
    const measure = () => setLong(node.scrollHeight > 2 * parseFloat(getComputedStyle(node).lineHeight) + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);
  return h('div', { className: 'af-summary' },
    h('p', { ref, className: 'af-detail-summary' + (expanded ? '' : ' is-clamped') }, text || '暂无简介'),
    long && h('button', {
      type: 'button', className: 'af-summary-toggle', 'aria-expanded': expanded, onClick: () => setExpanded(!expanded),
    }, expanded ? '收起简介' : '展开简介'));
}

/** 影片详情页：展示信息与线路/选集，播放与续播交给 FilmPlayer。 */
export function FilmDetailView({
  detail, loading, error, favorite, busyKey, detailLine, playing,
  onRetry, onBack, onToggleFavorite, onPlay, onSetLine,
}) {
  if (loading) return h(StateBlock, { kind: 'loading', text: '正在加载影片详情与播放线路…' });
  if (error) {
    return h(ErrorState, { title: '影片详情加载失败', message: error, actions: [
      { label: '重试', icon: 'refresh', onClick: onRetry },
      { label: '返回', icon: 'back', cls: 'is-ghost', onClick: onBack },
    ] });
  }
  const detailNow = detail;
  if (!detailNow) {
    return h(EmptyState, { icon: 'film', title: '影片信息不可用', text: '请返回重新选择。', actions: [{ label: '返回', onClick: onBack }] });
  }
  const metaChips = h('div', { className: 'af-chips' },
    detailNow.year ? h('span', { className: 'af-chip' }, detailNow.year) : null,
    detailNow.category ? h('span', { className: 'af-chip' }, detailNow.category) : null,
    detailNow.remarks ? h('span', { className: 'af-chip is-gold' }, detailNow.remarks) : null,
    detailNow.siteName && h('span', { className: 'af-chip is-plain', title: detailNow.siteName },
      h(AfIcon, { name: 'server', size: 13 }), h('span', null, detailNow.siteName)));
  const info = h('div', { className: 'af-detail-info' },
    h('h2', { className: 'af-detail-name' }, detailNow.name),
    h('div', { className: 'af-detail-actions' },
      h('button', { className: 'af-btn is-sm is-ghost af-detail-favorite', type: 'button', 'aria-pressed': favorite,
        disabled: busyKey === 'favorite', onClick: () => onToggleFavorite(detailNow) },
        h(AfIcon, { name: favorite ? 'heartFilled' : 'heart', size: 15 }), '收藏'),
      h('button', { className: 'af-btn is-ghost is-sm af-detail-back', type: 'button', onClick: onBack },
        h(AfIcon, { name: 'back', size: 15 }), '返回')),
    metaChips,
    h(Summary, { key: detailNow.id, text: detailNow.summary }));
  const bodyChildren = [h('div', { key: 'top', className: 'af-detail-top' }, h(Poster, { url: detailNow.poster, extra: 'is-big' }), info)];
  const lines = Array.isArray(detailNow.lines) ? detailNow.lines : [];
  if (!lines.length) {
    bodyChildren.push(h('div', { key: 'no-lines', className: 'af-no-lines' }, h(AfIcon, { name: 'info', size: 16 }), h('span', null, '该影片暂时没有可播放的线路，可能资源已失效或站点限制了播放。')));
    return h('div', { className: 'af-detail' }, bodyChildren);
  }
  const lineIndex = Math.min(Math.max(0, detailLine || 0), lines.length - 1);
  const line = lines[lineIndex];
  const sameVideo = !!playing && playing.detail && playing.siteId === detailNow.siteId && String(playing.videoId) === String(detailNow.id);
  bodyChildren.push(h('div', { key: 'lines', className: 'af-lines' },
    h('div', { className: 'af-lines-head' },
      h(AfIcon, { name: 'film', size: 16 }), h('span', null, '播放线路'),
      h('div', { className: 'af-lines-row' }, lines.map((item, index) => h('button', {
        key: index, className: `af-line-chip ${index === lineIndex ? 'is-active' : ''}`, type: 'button',
        'aria-pressed': index === lineIndex, 'data-line-index': index, onClick: () => onSetLine(index),
        title: item.name || undefined,
      }, h('span', null, item.name || `线路${index + 1}`)))),
      h('span', { className: 'af-sub-label', 'aria-live': 'polite' }, `共 ${line.episodes?.length ?? 0} 集`)),
    h('div', { key: `${lineIndex}:${line.name || ''}`, className: 'af-ep-grid' }, (line.episodes || []).map((episode, index) => {
      const active = sameVideo && playing.lineIndex === lineIndex && playing.episodeIndex === index;
      return h('button', {
        key: `${lineIndex}:${index}`, className: `af-ep ${active ? 'is-active' : ''}`, type: 'button', title: episode.name || `第${index + 1}集`, 'data-ep-index': index,
        onClick: () => onPlay(lineIndex, index),
      }, episode.name && !/^第?\s*\d+\s*[集话期]?$/u.test(episode.name)
        ? h('span', { className: 'af-ep-index' }, String(index + 1).padStart(2, '0')) : null,
      h('span', { className: 'af-ep-name' }, episode.name || `第${index + 1}集`));
    }))));
  return h('div', { className: 'af-detail' }, bodyChildren);
}
