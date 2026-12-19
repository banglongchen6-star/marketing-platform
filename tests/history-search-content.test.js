'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {emptyData} = require('../organization-store');

function setup() {
  const db = emptyData('domestic');
  db._organization = {id:'domestic', region:'domestic'};
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [2026,11,19,12])); }
  }
  let saves = 0;
  const ctx = vm.createContext({
    DB:db, Date:FixedDate,
    console:{log(){}}, window:{DB:db, addEventListener(){}},
    saveData(){saves++;}, escapeHtml:String,
  });
  const source = name => fs.readFileSync(path.join(__dirname, '../extracted/media-workbench/js', name), 'utf8');
  vm.runInContext(source('schedule/data.js'), ctx);
  vm.runInContext(source('history-search.js'), ctx);
  ctx.HistorySearch = ctx.window.HistorySearch;
  vm.runInContext(source('schedule/communication.js').replace(
    /^  window.CommunicationPage =/m,
    '  window.audit = {state, renderList, renderCompanySearchList, _companyList}; window.CommunicationPage ='
  ), ctx);
  const audit = ctx.window.audit;
  audit.state.year = 2026;
  audit.state.month = 12;
  return {db, sd:ctx.window.ScheduleData, ...audit, saves:()=>saves};
}

const publication = (id, date, platform='抖音') => ({id, platform, date, link:'https://example.com/' + id});
const content = (id, publications, extra={}) => ({id, kol_name:'搜索达人', price:100, publications, ...extra});

test('content results span historical months, paginate eligible visible records, respect platform and date order, restore month',()=>{
  const {db, sd, state, renderList} = setup();
  db.contents = [
    content('newer', [publication('pnew','2026-12-02')]),
    ...Array.from({length:51}, (_,i)=>content('old'+i, [publication('p'+i,'2026-09-'+String(1+i%30).padStart(2,'0'))])),
    content('other-platform',[publication('p-oth','2026-11-17','小红书')]),
    content('frozen',[publication('p-frozen','2026-10-17')]),
    content('paid',[publication('p-paid','2026-11-18')]),
  ];
  db.settlements = [{id:'st', content_id:'paid', payments:[{paid_date:'2026-11-18'}]}];
  db.frozenMonths = ['2026-10'];
  state.mainPlatform = '抖音';
  state.q = '搜索达人';
  const first = renderList();
  assert.match(first, /找到 54 条/);
  assert.match(first, /第 1 \/ 2 页/);
  assert.match(first, /data-id="newer"/);
  assert.doesNotMatch(first, /data-id="other-platform"/);
  assert.match(first, /已冻结/);
  assert.equal(state.visibleIds.size, 48);
  assert.equal(state.visibleIds.has('frozen'), false);
  assert.equal(state.visibleIds.has('paid'), false);
  assert.equal(sd.getCommunicationKPI({year:2026,month:12,mainPlatform:'抖音'}).totalPrice,100);
  state.selectedIds.add('newer');
  state.searchPage=1;
  assert.match(renderList(), /第 2 \/ 2 页/);
  assert.equal(state.selectedIds.size,0);
  assert.equal(state.visibleIds.size,4);
  state.q='';
  assert.doesNotMatch(renderList(), /data-id="old\d+"/);
  assert.match(renderList(), /data-id="newer"/);
});

test('all-platform history keeps secondary publication dates and record-level freeze before any mutation',()=>{
  const {db, sd, state, renderList, saves} = setup();
  db.contents = [
    content('old', [publication('main','2026-09-12'), publication('sync','2026-11-25','小红书')]),
    content('new',[publication('recent','2026-11-20')]),
    content('open',[publication('open-p','2026-12-01')])
  ];
  db.frozenMonths=['2026-09'];
  state.q='搜索达人';
  const html=renderList();
  assert.ok(html.indexOf('data-id="old"') < html.indexOf('data-id="new"'));
  assert.match(html,/找到 3 条/);
  assert.equal(state.visibleIds.has('old'),false);
  const before=JSON.stringify(db);
  assert.throws(()=>sd.updateContent('old',{fans:10}),/冻结/);
  assert.throws(()=>sd.deleteContent('old'),/冻结/);
  assert.throws(()=>sd.updateContent('open',{publications:[publication('p','2026-09-01')]}),/冻结/);
  assert.equal(JSON.stringify(db),before);
  assert.equal(saves(),0);
  db.settlements=[{id:'paid-link',content_id:'open',payments:[{actual_paid_date:'2026-12-10'}]}];
  assert.throws(()=>sd.deleteContent('open'),/付款记录/);
});

test('company search matches historical titles with an independent account filter and a fixed selected month',()=>{
  const {db, state, renderCompanySearchList, _companyList} = setup();
  db.company_posts = [
    {id:'old', date:'2026-09-21', title:'测试公司发布', accounts:['A']},
    {id:'new', date:'2026-12-01', title:'测试公司发布', accounts:['A']},
    {id:'other', date:'2026-11-12', title:'测试公司发布', accounts:['B']}
  ];
  state.mainPlatform='公司账号';
  state.coQuery='测试公司';
  state.coAccount='A';
  assert.match(renderCompanySearchList(),/找到 2 条/);
  assert.match(renderCompanySearchList(),/2026-09-21/);
  assert.doesNotMatch(renderCompanySearchList(),/2026-11-12/);
  assert.equal(_companyList().length,1);
  state.coQuery='';
  assert.doesNotMatch(renderCompanySearchList(),/2026-09-21/);
});
