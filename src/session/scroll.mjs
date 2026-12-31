import * as React from 'react';

// 快速切换可能先于浏览器派发 scroll，卸载时再同步一次可见容器的实际位置。
export function useScroll(session, key, ready = true, ref = null) {
  const current = React.useRef(null);
  const record = React.useCallback(node => {
    if (ready && session && node?.clientHeight) session.move(key, node.scrollTop);
  }, [key, session, ready]);
  const attach = React.useCallback(node => {
    if (!node) record(current.current);
    current.current = node;
    if (ref) ref.current = node;
    if (node && ready && session) node.scrollTop = session.scroll(key);
  }, [session, key, ready, ref, record]);
  return { ref: attach, onScroll: () => record(current.current) };
}
