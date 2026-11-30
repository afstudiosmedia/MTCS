import test from 'node:test';import assert from 'node:assert/strict';import{fieldRegion,selectionBox,validRegion}from '../web/field-region.mjs';import{restoreReviewedRows}from '../web/native-review.mjs';
const line=(text,box,source='pdf-text')=>({text,box,source});
const job={pages:[{page:1,lines:[line('Cover sheet',[50,50,400,70])]},{page:2,lines:[line('County: FICTIONAL',[50,60,300,80]),line('Morgan Fictional VS Alex Example',[100,120,700,140]),line('NOTICE TO: Morgan Fictional, 123 Example Lane, Demo Town, TN 11111',[50,200,900,220])]}]};
const row={page:1,county:'FICTIONAL',party:'Morgan Fictional',plaintiff:'Morgan Fictional',address:'123 Example Lane, Demo Town, TN 11111',evidence:{county:{page:2},party:{page:2},plaintiff:{page:2},address:{page:2}},conflicts:[]};
test('county, recipient, plaintiff and address resolve to different source areas',()=>{
 const regions=['county','party','plaintiff','address'].map(key=>fieldRegion(job,row,key));for(const region of regions){assert.equal(region.page,2);assert(validRegion(region.box));}assert.equal(new Set(regions.map(r=>String(r.box))).size,4);assert(regions[1].box[1]>regions[2].box[1]);assert(regions[3].box[0]>regions[1].box[0]);assert(regions[3].box[2]>regions[1].box[2]);
});
test('unknown or ambiguous fields require selection instead of rereading a shared page header',()=>{
 const unknown=fieldRegion(job,{...row,county:'Unknown County'},'county');assert.equal(unknown.box,null);
 const shared={...row,party:'Edited name',address:'Edited address',evidence:{party:{page:2,box:[50,200,900,220]},address:{page:2,box:[50,200,900,220]}}};assert.equal(fieldRegion(job,shared,'party').box,null);assert.equal(fieldRegion(job,shared,'address').box,null);
});
test('word boxes isolate the value instead of the whole combined line',()=>{
 const pages=[{page:1,lines:[{text:'Name Morgan Fictional Address 123 Example Lane',box:[0,100,900,130],words:[{text:'Name',box:[0,100,70,130]},{text:'Morgan',box:[80,100,190,130]},{text:'Fictional',box:[200,100,350,130]},{text:'Address',box:[400,100,520,130]},{text:'123',box:[530,100,590,130]},{text:'Example',box:[600,100,730,130]},{text:'Lane',box:[740,100,850,130]}],source:'ocr'}]}];
 assert.deepEqual(fieldRegion({pages},{page:1,party:'Morgan Fictional'},'party').box,[76,96,354,134]);
});
test('selected areas and source page survive applying and restoring edited values',()=>{
 const old={...row,party:'Corrected name',editedFields:['party'],evidence:{party:{page:2,box:[90,200,350,220],cropBox:[100,190,400,230]}}};const restored=restoreReviewedRows([row],[old])[0];assert.deepEqual(restored.evidence.party.cropBox,[100,190,400,230]);assert.equal(restored.evidence.party.page,2);assert.deepEqual(fieldRegion(job,restored,'party').box,[100,190,400,230]);
});
test('selection is clamped, direction independent and rejects an accidental tap',()=>{assert.deepEqual(selectionBox([700,300],[100,100]),[100,100,700,300]);assert.deepEqual(selectionBox([-10,-10],[1010,1100]),[0,0,1000,1000]);assert.equal(selectionBox([100,100],[100,100]),null);});
test('rotated OCR boxes map back onto the original page preview',()=>{
 const region=fieldRegion({pages:[{page:1,rotation:90,lines:[line('Morgan Fictional',[100,200,400,230],'ocr')]}]},{page:1,party:'Morgan Fictional'},'party');assert.deepEqual(region.box,[194,580,236,920]);
});
test('combining a saved single assignment retains its selected crop even when its value was unchanged',async()=>{
 const {combineSingleRows}=await import('../web/native-review.mjs');const saved={...row,caseNumber:'26-ONE',evidence:{party:{page:2,cropBox:[100,200,400,230]}}};
 const second={page:2,party:row.party,caseNumber:'26-ONE',serviceInstrument:'SUMMONS',evidence:{party:{page:2,box:[90,190,410,240]}},conflicts:[]};assert.deepEqual(combineSingleRows([saved,second])[0].evidence.party.cropBox,[100,200,400,230]);
});
test('a narrow house-number word remains inside the selected address area',()=>{
 const page={page:1,lines:[{text:'1 Example Lane',source:'ocr',box:[100,100,400,120],words:[{text:'1',box:[100,100,102,120]},{text:'Example',box:[110,100,300,120]},{text:'Lane',box:[310,100,400,120]}]}]};assert.equal(fieldRegion({pages:[page]},{page:1,address:'1 Example Lane'},'address').box[0],96);
});
