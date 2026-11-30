import test from 'node:test';import assert from 'node:assert/strict';import{savedAddressSuggestions}from '../web/addresses.mjs';
test('offline address suggestions include case and actual attempt addresses, filter partial input, and remove duplicates',()=>{
 const data={cases:[{address:'123 Example Lane, Demo Town, TN 11111',attempts:[{address:'456 Example Road, Demo Town, TN 11111'}]},{address:'123 Example Lane, Demo Town, TN 11111'}]};
 assert.equal(savedAddressSuggestions(data,'123 Ex')[0].value,data.cases[0].address);assert.equal(savedAddressSuggestions(data,'456 demo')[0].value,data.cases[0].attempts[0].address);assert.equal(savedAddressSuggestions(data,'Example').length,2);assert.deepEqual(savedAddressSuggestions(data,'z'),[]);assert.deepEqual(savedAddressSuggestions(null,'123'),[]);
});
