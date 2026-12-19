'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const listeners = new Map();
  const input = { value: '', isConnected: true, addEventListener(type, listener) { listeners.set(type, listener); } };
  const frames = new Map(), updates = [], paints = [];
  let nextFrame = 0;
  const context = vm.createContext({
    window: {}, requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../extracted/media-workbench/js/history-search.js'), 'utf8'), context);
  context.window.HistorySearch.bindInput(input, v => updates.push(v), v => paints.push(v));
  return {
    input, updates, paints,
    event(type, value, options = {}) { input.value = value; listeners.get(type)({ ...options }); },
    flush() { for (const [id, callback] of [...frames]) { frames.delete(id); callback(); } },
  };
}

test('Chinese composing characters paint before commit; intermediate pinyin waits, final events deduplicate', () => {
  const s = setup();
  s.event('input', 'baozou', { isComposing: true, data: 'baozou' });
  s.flush();
  assert.deepEqual(s.paints, []);
  s.event('input', '暴走', { isComposing: true, data: '暴走' });
  s.event('input', '暴走馒头', { isComposing: true, data: '暴走馒头' });
  assert.deepEqual(s.updates, ['暴走', '暴走馒头']);
  s.flush();
  assert.deepEqual(s.paints, ['暴走馒头']);
  s.event('compositionend', '暴走馒头', { data: '暴走馒头' });
  s.event('input', '暴走馒头');
  s.flush();
  assert.deepEqual(s.paints, ['暴走馒头']);
});

test('composition end alone paints the committed term, clear is immediate, and repeat searches work', () => {
  const s = setup();
  s.event('input', 'mantuo', { isComposing: true, data: 'mantuo' });
  s.event('compositionend', '馒头', { data: '馒头' });
  s.flush();
  assert.deepEqual(s.paints, ['馒头']);
  s.event('search', '');
  assert.deepEqual(s.paints, ['馒头', '']);
  s.event('input', '馒头');
  s.flush();
  assert.deepEqual(s.paints, ['馒头', '', '馒头']);
  s.event('input', '另一个');
  s.input.isConnected = false;
  s.flush();
  assert.deepEqual(s.paints, ['馒头', '', '馒头']);
});
