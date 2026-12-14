// Uses the Firebase Rules test API with synthetic documents. Does not write production data.
const fs=require('fs');
const base=process.env.FIREBASE_TOOLS_LIB || '/usr/local/lib/node_modules/firebase-tools/lib/';
const auth=require(base+'auth'); auth.setActiveAccount({},auth.getGlobalDefaultAccount());
const {Client}=require(base+'apiv2');
const client=new Client({urlPrefix:'https://firebaserules.googleapis.com',apiVersion:'v1'});
const prefix='/databases/(default)/documents/';
const now=Date.now();
const exams={durationMinutes:30,classId:'c',teacherId:'t',requireSubmissionApproval:true};
const initial={examId:'e',studentId:'s',status:'in_progress',startedAt:new Date(now).toISOString(),startedAtMs:now,answers:{essayAnswers:['draft']}};
const cases=[];
function add(label,uid,method,path,before,after,allow,token={campusLogin:1,campusSession:'test'}){
 const docs={
   'users/s':{role:'student',deviceLogin:1,deviceRevision:'test',browserSessions:{extra:2},studentProfileComplete:true,studentProfileVersion:2,studentPhoto:{status:'approved'}},
   'users/t':{role:'teacher'}, 'users/x':{role:'teacher'}, 'users/a':{role:'admin'},
   'users/p':{role:'parent',studentId:'s'}, 'exams/e':exams,
   'classes/c':{teacherIds:['t'],studentIds:['s']},
   [`privacyConsents/${uid}/versions/2026-11-24`]:{},
   'examMonitoring/e/controls/s':null,
   [path]:before
 };
 const functionMocks=Object.entries(docs).flatMap(([key,value])=>{
   const args=[{exact_value:prefix+key}];
   return [
     ...(value ? [{function:'get',args,result:{value:{data:value}}}] : []),
     {function:'exists',args,result:{value:!!value}}
   ];
 });
 cases.push({label,test:{
   expectation:allow?'ALLOW':'DENY',
   request:{time:new Date(now).toISOString(),auth:{uid,token},method,path:prefix+path,resource:{data:after||{}}},
   resource:{data:before||{}},functionMocks
 }});
}
add('autosave own active','s','update','examResults/e_s',initial,{...initial,answers:{essayAnswers:['new']},answersSavedAt:1},true);
const expiredStart=now-31*60000;
const expired={...initial,startedAtMs:expiredStart,startedAt:new Date(expiredStart).toISOString()};
add('deny expired autosave','s','update','examResults/e_s',expired,{...expired,answers:{essayAnswers:['new']},answersSavedAt:1},false);
add('deny direct complete','s','update','examResults/e_s',initial,{...initial,status:'completed'},false);
add('deny self approval','s','update','examResults/e_s',initial,{...initial,submissionState:'approved'},false);
add('deny score write','s','update','examResults/e_s',initial,{...initial,score:10},false);
const pending={...initial,submissionState:'pending'};
add('deny pending answer edit','s','update','examResults/e_s',pending,{...pending,answers:{}},false);
add('allow pending reconnection','s','update','examResults/e_s',pending,{...pending,screenPeerId:'new'},true);
add('teacher reads','t','get','examResults/e_s',initial,null,true);
add('unassigned teacher denied','x','get','examResults/e_s',initial,null,false);
add('approved additional browser','s','get','examResults/e_s',initial,null,true,{auth_time:2,campusLogin:2,campusSession:'extra'});
add('outdated additional session','s','get','examResults/e_s',initial,null,false,{auth_time:1,campusLogin:1,campusSession:'extra'});
add('deny missing device session','s','get','examResults/e_s',initial,null,false,{auth_time:1});
add('deny superseded device session','s','get','examResults/e_s',initial,null,false,{auth_time:1,campusLogin:1,campusSession:'previous'});
add('student own read','s','get','examResults/e_s',initial,null,true);
add('parent cannot read draft grade directly','p','get','examResults/e_s',{...initial,status:'graded',score:9,isPublished:false},null,false);
add('parent cannot read a published result directly','p','get','examResults/e_s',{...initial,status:'graded',score:9,isPublished:true},null,false);
add('teacher grades','t','update','examResults/e_s',{...initial,status:'completed'},{...initial,status:'graded',score:9},true);
add('deny student role elevation','s','update','users/s',{role:'student'},{role:'admin'},false);
add('deny changing exam approval','s','update','exams/e',exams,{...exams,requireSubmissionApproval:false},false);
add('deny private snapshot write','s','create','examMonitoring/e/submissionRequests/s',null,{state:'approved'},false);
add('deny private snapshot read','s','get','examMonitoring/e/submissionRequests/s',{state:'pending'},null,false);
// The emulator covers the allowed preflight write with native Firestore timestamps.
add('deny direct in-progress creation','s','create','examResults/e_s',null,initial,false);
add('deny starting completed','s','create','examResults/e_s',null,{...initial,status:'completed'},false);
(async()=>{const response=await client.post('/projects/student-management-fireb-a3829:test',{source:{files:[{name:'firestore.rules',content:fs.readFileSync('firestore.rules','utf8')}]},testSuite:{testCases:cases.map(c=>c.test)}},{skipLog:{body:true,resBody:true}});const body=response.body;fs.writeFileSync('/private/tmp/lms-rules-test-results.json',JSON.stringify(body,null,2));if(body.issues) console.log(JSON.stringify(body.issues));(body.testResults||[]).forEach((r,i)=>console.log(cases[i].label+': '+r.state));if(body.testResults?.length!==cases.length||body.testResults.some(r=>r.state!=='SUCCESS'))process.exitCode=1;})().catch(e=>{console.error(e.message);process.exitCode=1});
