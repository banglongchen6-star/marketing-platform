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

  window.HistorySearch = { page, pageInfo, pageSize, controls };
})();
