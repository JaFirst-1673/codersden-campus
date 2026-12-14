const test = require('node:test');
const assert = require('node:assert/strict');
const {isPcapModuleComplete}=require('./pcapProgressStatus');

test('advancement requires every assigned response and five distinct verified slots',()=>{
 const m={practice:{questionIds:['q1','q2'],answers:{q1:{correct:false}}},minitests:{}};
 for(let n=1;n<=4;n++)m.minitests[n]={status:'passed',attempts:[{passed:true},{passed:true}]};
 m.minitests[11]={status:'passed'};
 assert.equal(isPcapModuleComplete(m),false);
 m.practice.answers.q2={correct:true};
 assert.equal(isPcapModuleComplete(m),false);
 m.minitests[7]={status:'passed'};
 assert.equal(isPcapModuleComplete(m),true);
 delete m.practice.answers.q1;
 assert.equal(isPcapModuleComplete(m),false);
});
