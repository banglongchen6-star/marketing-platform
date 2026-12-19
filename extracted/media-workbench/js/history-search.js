(() => {
  'use strict';

  const pageSize = 50;

  function pageInfo(total, pageIndex) {
    const count = Math.max(1, Math.ceil(total / pageSize));
    const index = Math.min(count - 1, Math.max(0, Math.floor(Number(pageIndex) || 0)));
    return { total, index, count };
  }

  function page(items, pageIndex) {
    const result = pageInfo(items.length, pageIndex);
    const start = result.index * pageSize;
    return { ...result, items: items.slice(start, start + pageSize) };
  }

  function controls({ total, index, count }, onPageFunction, scope = '全部月份') {
    return `<div class="history-search-controls">
      <span role="status">${escapeHtml(scope)} · 找到 ${total} 条</span>
      ${count > 1 ? `<nav aria-label="搜索结果分页">
        <button class="btn btn-secondary btn-sm" type="button" onclick="${onPageFunction}(${index - 1})" ${index === 0 ? 'disabled' : ''}>上一页</button>
        <span>第 ${index + 1} / ${count} 页</span>
        <button class="btn btn-secondary btn-sm" type="button" onclick="${onPageFunction}(${index + 1})" ${index + 1 === count ? 'disabled' : ''}>下一页</button>
      </nav>` : ''}
    </div>`;
  }

  // 保持输入框及中文输入法状态；同一帧只重绘一次，已出现的汉字不必等待上屏。
  function bindInput(input, update, paint) {
    if (!input) return;
    let accepted = input.value;
    let painted = accepted;
    let frame = 0;

    function change(event) {
      if (event.isComposing && !/\p{Script=Han}/u.test(event.data || '') &&
          !/\p{Script=Han}$/u.test(input.value)) return;
      const value = input.value;
      const changed = value !== accepted;
      if (!changed && painted === value && !frame) return;
      if (changed) {
        accepted = value;
        update?.(value);
      }
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      const redraw = () => {
        frame = 0;
        if (!input.isConnected || input.value !== value) return;
        paint(value);
        painted = value;
      };
      if (!value.trim()) redraw();
      else frame = requestAnimationFrame(redraw);
    }

    input.addEventListener('input', change);
    input.addEventListener('compositionend', change);
    input.addEventListener('search', change);
  }

  window.HistorySearch = { page, pageInfo, pageSize, controls, bindInput };
})();
