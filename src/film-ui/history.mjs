import * as React from 'react';
import { fmtTime } from '../media-time.mjs';
import { AfIcon, EmptyState, Poster, fmtDate } from './shared.mjs';

const h = React.createElement;

function watchedAt(stamp) {
  const date = fmtDate(stamp);
  if (!date) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (stamp < yesterday || stamp > Date.now()) return date;
  return (stamp >= today ? '今天 ' : '昨天 ') + date.slice(-5);
}

function HistoryItem({ item, grid, onResume, onRemove }) {
  const progress = Math.max(0, Number(item.progress) || 0);
  const duration = Number(item.duration) || 0;
  const percent = duration > 0 ? Math.min(100, progress / duration * 100) : 0;
  const time = !progress ? '未开始' : duration > 0 ? `${fmtTime(progress)} / ${fmtTime(duration)}` : `看到 ${fmtTime(progress)}`;
  const track = h('span', { className: 'af-progress-track' },
    h('span', { className: 'af-progress-fill', style: { width: `${percent}%` } }));
  const source = [item.siteName, item.lineName, item.episodeName].filter(Boolean).join(' · ');
  const remove = h('button', {
    className: grid ? 'af-card-remove' : 'af-icon-btn', type: 'button', title: '移除记录',
    'aria-label': `移除 ${item.title} 的观看记录`, onClick: () => onRemove(item.id),
  }, h(AfIcon, { name: 'close', size: 16 }));
  const resume = {
    type: 'button', onClick: () => onResume(item), title: [item.title, source].filter(Boolean).join(' · '),
    'aria-label': `继续观看 ${item.title} ${item.episodeName || ''} ${time}`,
  };
  if (!grid) return h('div', { className: 'af-history-row' },
    h('button', { ...resume, className: 'af-history-resume' },
      h(Poster, { url: item.poster, extra: 'is-thumb' }),
      h('span', { className: 'af-history-main' },
        h('span', { className: 'af-history-title' }, item.title),
        h('span', { className: 'af-history-meta' }, source || '未知线路'),
        h('span', { className: 'af-history-progress' }, track, h('span', { className: 'af-history-time' }, time)))),
    h('div', { className: 'af-history-side' }, h('span', { className: 'af-history-date' }, fmtDate(item.updatedAt)), remove));

  return h('div', { className: 'af-history-card' },
    h('button', { ...resume, className: 'af-card' },
      h('div', { className: 'af-history-art' },
        h(Poster, { url: item.poster }),
        h('span', { className: 'af-history-play' }, h(AfIcon, { name: 'play', size: 26 })),
        h('div', { className: 'af-history-caption' },
          h('div', null, h('span', null, progress ? '继续观看' : item.episodeName), h('span', null, time)), track)),
      h('span', { className: 'af-card-title' }, item.title),
      h('span', { className: 'af-card-meta', title: source }, [item.episodeName, watchedAt(item.updatedAt)].filter(Boolean).join(' · '))),
    remove);
}

export function FilmHistory({ history = [], layout, onLayout, onRemove, onResume, onSearch, clearHistory, confirmClearHistory }) {
  if (!history.length) return h(EmptyState, {
    icon: 'history', title: '还没有观看记录', text: '看过的影片会带着进度保存在这里，随时可以接着上次的位置继续看。',
    actions: [{ label: '去搜索影片', icon: 'search', onClick: onSearch }],
  });
  const grid = layout === 'grid';
  return h('div', { className: 'af-history-wrap' },
    h('div', { className: 'af-result-head' },
      h('div', { className: 'af-result-summary' }, h('strong', null, '观看历史'), ` 共 ${history.length} 条记录`),
      h('div', { className: 'af-history-tools' },
        h('button', { className: `af-btn ${confirmClearHistory ? 'is-danger' : 'is-ghost'} is-sm`, type: 'button', onClick: clearHistory },
          h(AfIcon, { name: 'trash', size: 14 }), confirmClearHistory ? '再点一次确认清空' : '清空历史'),
        h('div', { className: 'ac-layout-switch', role: 'group', 'aria-label': '观看历史视图' },
          [['list', '列表视图'], ['grid', '卡片视图']].map(([mode, label]) =>
            h('button', { key: mode, type: 'button', title: label, 'aria-label': label,
              'aria-pressed': layout === mode, onClick: () => onLayout(mode) }, h(AfIcon, { name: mode, size: 17 })))))),
    h('div', { className: grid ? 'af-history-grid' : 'af-history' },
      history.map(item => h(HistoryItem, { key: item.id || `${item.siteId}:${item.videoId}`, item, grid, onResume, onRemove }))));
}
