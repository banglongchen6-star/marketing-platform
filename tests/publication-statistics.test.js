'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { emptyData } = require('../organization-store');
const source = name => fs.readFileSync(path.join(__dirname, '../extracted/media-workbench/js/schedule', name), 'utf8');
const month = {year:2026, month:12};
function setup() {
  const db = emptyData('domestic');
  db._organization={id:'domestic',region:'domestic'};
  class FixedDate extends Date { constructor(...args) { super(...(args.length ? args : [2026,11,3,12])); } }
  const ctx = { DB:db, Date:FixedDate, console:{log(){}}, window:{DB:db, addEventListener(){}}, saveData(){throw Error('Statistics must not save');} };
  vm.createContext(ctx);vm.runInContext(source('data.js'),ctx);
  vm.runInContext(source('monthly-plan.js').replace(/^  window.MonthlyPlanPage =/m,'  window.auditDashboard = computeData; window.MonthlyPlanPage ='),ctx);
  ctx.XLSX={utils:{aoa_to_sheet:rows=>({rows}),book_new:()=>({}),book_append_sheet:(wb,ws)=>{wb.sheet=ws;}}};
  vm.runInContext(source('communication-excel.js'),ctx);
  return {db,sd:ctx.window.ScheduleData,dashboard:()=>ctx.window.auditDashboard({start:'2026-12-01',end:'2026-12-31'}),excel:ctx.window.CommunicationExcel};
}
const pub=(date, extra={})=>({platform:'抖音',date,link:'',...extra});
const content=(id,price,publications,extra={})=>({id,kol_name:id,price,publications,...extra});
test('empty auto records do not inflate spend or dashboard distributions; no data mutation',()=>{
  const {db,sd,dashboard,excel}=setup();
  db.contents=[content('published-a',2000,[pub('2026-12-02',{link:'https://example.com/a'})]),content('published-b',100,[pub('2026-12-02',{link:'https://example.com/b'})]),content('future-a',300,[pub('2026-12-05')],{auto_created:true}),content('future-b',800,[pub('2026-12-06'),pub('2026-12-06',{platform:'B站'})],{auto_created:true})];
  const before=JSON.stringify(db);
  assert.equal(sd.getCommunicationKPI(month).totalSpend,2100);
  assert.equal(sd.getCommunicationKPI(month).pendingBudget,1100);
  assert.equal(sd.getBrandRoiMatrix(month).kpi.brandSpend,2100);
  const d=dashboard();assert.equal(d.brandSpend,2100);assert.equal(d.pubCount,2);assert.equal(d.contentCount,2);assert.equal(d.typeAgg[0].count,2);assert.equal(d.platDist.length,1);
  const rows=excel.exportToWorkbook(2026,12,'全部').sheet.rows;assert.equal(rows.length,3);assert.equal(rows[1][1]+rows[2][1],2100);
  assert.equal(JSON.stringify(db),before);
});
test('past empty records remain pending; scheduled-only budget is counted once with BD/platform filters',()=>{
  const {db,sd}=setup();db.schedules=[{id:1,kol_name:'A',amount:300,bd_id:'bd',schedule_date:'2026-12-02',platforms:['抖音','B站']},{id:2,kol_name:'B',amount:800,bd_id:'other',schedule_date:'2026-12-08',platforms:['小红书']}];
  db.contents=[content('empty1',null,[pub('2026-12-02')],{schedule_id:1}),content('empty2',null,[pub('2026-12-02')],{schedule_id:1})];
  assert.equal(sd.getCommunicationKPI(month).pendingBudget,1100);
  assert.equal(sd.getCommunicationKPI({...month,bd_id:'bd'}).pendingBudget,300);
  assert.equal(sd.getCommunicationKPI({...month,mainPlatform:'B站'}).pendingBudget,0);
  assert.equal(sd.getCommunicationKPI(month).totalSpend,0);
});
test('future metrics/links do not leak into past rows; arriving records count without changing data',()=>{
  const {db,sd}=setup();db.contents=[content('future',600,[pub('2026-12-05',{link:'https://example.com',views:10,promo_cost:100})]),content('mixed',50,[pub('2026-12-01'),pub('2026-12-06',{link:'https://example.com'})])];
  assert.equal(sd.getCommunicationKPI(month).totalSpend,0);assert.equal(sd.getBrandRoiMatrix(month).kpi.brandSpend,0);
  const after=sd.getCommunicationKPI({...month,asOf:'2026-12-06'});assert.equal(after.totalSpend,750);assert.equal(after.publicationCount,3);
});
test('cross-month and platform stats count fee only on eligible original main row',()=>{
  const {db,sd,excel,dashboard}=setup();db.contents=[content('cross',900,[pub('2026-11-29',{link:'https://example.com/a',views:9}),pub('2026-12-02',{platform:'B站',link:'https://example.com/b',views:2,promo_cost:50}),pub('2026-12-09',{platform:'小红书',link:'https://example.com/c',views:3,promo_cost:80})])];
  const k=sd.getCommunicationKPI(month);assert.equal(k.totalPrice,0);assert.equal(k.totalSpend,50);assert.equal(k.totalViews,2);assert.equal(k.cpm,2.5);assert.equal(k.publicationCount,1);assert.equal(k.pendingBudget,0);
  assert.equal(sd.getCommunicationKPI({...month,mainPlatform:'抖音'}).totalSpend,0);
  assert.equal(sd.getBrandRoiMatrix(month).kpi.brandSpend,50);assert.equal(dashboard().brandSpend,50);
  const rows=excel.exportToWorkbook(2026,12,'全部').sheet.rows;assert.equal(rows.length,2);assert.equal(rows[1][1],'');assert.equal(rows[1][4],'B站');
  assert.equal(sd.listContents({...month,withPlaceholders:true}).length,1);
});
test('existing slash link and measured activity remain compatible; undated publication is excluded',()=>{
  const {db,sd}=setup();db.contents=[content('video',100,[pub('2026-12-01',{link:'/'})]),content('measured',200,[pub('2026-12-01',{likes:1})]),content('undated',500,[pub('',{link:'https://example.com'})],{created_at:'2026-12-02'})];
  const k=sd.getCommunicationKPI(month);assert.equal(k.totalPrice,300);assert.equal(k.contentCount,2);assert.equal(k.pendingBudget,500);
});
test('overseas amounts use shared CNY conversion; replacement remains ROI-only',()=>{
  const {db,sd}=setup();db._organization.region='overseas';db._fx_rates={'2026-12-01':{rate:7,source:'test'}};
  db.contents=[content('actual',100,[pub('2026-12-01',{link:'/'})]),content('waiting',200,[pub('2026-12-05')])];db.roi_replacement_manual={'2026-12-01':30};
  assert.equal(sd.getCommunicationKPI(month).totalSpend,700);assert.equal(sd.getCommunicationKPI(month).pendingBudget,1400);assert.equal(sd.getBrandRoiMatrix(month).kpi.brandSpend,730);
});
