const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {historyOptions}=require('./profileHistory');

test('profile and account callables require app attestation as well as account checks',()=>{
  assert.equal(historyOptions.enforceAppCheck,true);
  for(const [file,names] of Object.entries({
    index:['adminResetPassword','adminUpdateUserEmail','createManagedAccount'],
    studentAvatar:['reviewStudentAvatar','setStudentAvatar','readReportStudentPortrait'],
    adminAccountProfile:['adminUpdateAccountProfile'],deleteManagedAccount:['deleteManagedAccount'],
    databaseConsole:['databaseConsole'],studentPersonalProfile:['saveStudentPersonalProfile'],profileDesk:['profileDesk']
  })){
    const code=readFileSync(join(__dirname,file+'.js'),'utf8');
    for(const name of names){
      const declaration=code.split('exports.'+name+' = onCall(')[1];
      assert.ok(declaration && /^\s*(?:\{\s*enforceAppCheck:\s*true\b|require\(['"]\.\/profileHistory['"]\)\.historyOptions,)/.test(declaration),name);
    }
  }
});
