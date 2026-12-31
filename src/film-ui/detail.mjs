import * as React from 'react';
import { AfIcon, Poster, StateBlock, EmptyState, ErrorState } from './shared.mjs';

const h = React.createElement;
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
    h('span', { className: 'af-chip is-plain' }, h(AfIcon, { name: 'server', size: 13 }), h('span', null, detailNow.siteName || '')),
    h('span', { className: 'af-chip is-plain' }, detailNow.adapter || ''));
  const info = h('div', { className: 'af-detail-info' },
    h('div', { className: 'af-detail-head' },
      h('h2', { className: 'af-detail-name' }, detailNow.name),
      h('button', { className: 'af-btn is-ghost af-detail-back', type: 'button', onClick: onBack },
        h(AfIcon, { name: 'back', size: 16 }), h('span', null, '返回'))),
    metaChips,
    detailNow.summary ? h('p', { className: 'af-detail-summary' }, detailNow.summary) : h('p', { className: 'af-detail-summary is-empty' }, '暂无简介'),
    h('div', { className: 'af-detail-actions' },
      h('button', { className: `af-btn ${favorite ? 'is-active' : 'is-ghost'}`, type: 'button', disabled: busyKey === 'favorite', onClick: () => onToggleFavorite(detailNow) },
        h(AfIcon, { name: favorite ? 'heartFilled' : 'heart', size: 16 }), h('span', null, favorite ? '已收藏' : '收藏'))));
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
    h('div', { className: 'af-lines-head' }, h(AfIcon, { name: 'film', size: 16 }), h('span', null, '播放线路'), h('span', { className: 'af-lines-hint' }, `共 ${lines.length} 条线路，点击线路切换，再选集播放`)),
    h('div', { className: 'af-lines-row' }, lines.map((item, index) => h('button', {
      key: `${index}:${item.id || item.url || ''}`, className: `af-line-chip ${index === lineIndex ? 'is-active' : ''}`, type: 'button', 'data-line-index': index, onClick: () => onSetLine(index),
    }, h('span', null, (item.name || `线路${index + 1}`).slice(0, 40)), h('span', { className: 'af-line-count' }, `${(item.episodes && item.episodes.length) ?? 0} 集`)))),
    h('div', { className: 'af-ep-head' },
      h('span', { className: 'af-sub-label' }, `线路：${line.name || `线路${lineIndex + 1}`}`),
      h('span', { className: 'af-sub-label' }, `共 ${(line.episodes && line.episodes.length) ?? 0} 集`)),
    h('div', { key: `${lineIndex}:${line.name || ''}`, className: 'af-ep-grid' }, (line.episodes || []).map((episode, index) => {
      const active = sameVideo && playing.lineIndex === lineIndex && playing.episodeIndex === index;
      return h('button', {
        key: `${lineIndex}:${index}`, className: `af-ep ${active ? 'is-active' : ''}`, type: 'button', title: episode.name || `第${index + 1}集`, 'data-ep-index': index,
        onClick: () => onPlay(lineIndex, index),
      }, h('span', { className: 'af-ep-index' }, String(index + 1).padStart(2, '0')), h('span', { className: 'af-ep-name' }, episode.name || `第${index + 1}集`));
    }))));
  return h('div', { className: 'af-detail' }, bodyChildren);
}
