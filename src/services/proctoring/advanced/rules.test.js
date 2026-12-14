import { evaluateRules, DEFAULT_RULES, changedAnswers, pixelDifference } from './rules';
const now=1000000;
const base={config:DEFAULT_RULES,students:[{studentId:'s',status:'in_progress'}],health:{s:{state:'receiving'}},content:{s:{staticSeconds:90}},events:[1,2,3].map(n=>({studentId:'s',type:'TAB',time:now-n*1000})),now,disconnectedSince:{s:now-25000}};
test('rules explain signals without conclusions and distinguish static content from transport failure',()=>{
    expect(evaluateRules(base).map(a=>a.rule)).toEqual(['connection','tabs','static']);
    expect(evaluateRules({...base,health:{s:{state:'stalled'}}}).map(a=>a.rule)).not.toContain('static');
    expect(evaluateRules({...base,config:{...DEFAULT_RULES,tabCount:4}}).map(a=>a.rule)).not.toContain('tabs');
});
test('excludes submitted, permitted and individually excluded students; ignores events during permission',()=>{
    for(const student of [{studentId:'s',status:'completed'},{studentId:'s',leavePermission:{until:now+1}}])expect(evaluateRules({...base,students:[student]})).toEqual([]);
    expect(evaluateRules({...base,config:{...DEFAULT_RULES,excludedStudents:['s']}})).toEqual([]);
    expect(evaluateRules({...base,students:[{studentId:'s',leavePermission:{from:now-10000,until:now-500}}]}).map(a=>a.rule)).not.toContain('tabs');
});
test('answer diff reports only changed saved fields; pixel comparison handles static and changed frames',()=>{
    expect(changedAnswers(null,{mcAnswers:['A']})).toEqual([]);
    expect(changedAnswers({mcAnswers:['A','B'],essayAnswers:['']},{mcAnswers:['A','C'],essayAnswers:['Hi']})).toEqual(['mcAnswers[2]','essayAnswers[1]']);
    expect(pixelDifference(new Uint8Array([0,0,0,255]),new Uint8Array([0,0,0,255]))).toBe(0);
    expect(pixelDifference(new Uint8Array([0,0,0,255]),new Uint8Array([255,255,255,255]))).toBe(255);
});
