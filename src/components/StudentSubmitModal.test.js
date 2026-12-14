import React from 'react';
import {act,render,screen,fireEvent} from '@testing-library/react';
import StudentSubmitModal from './StudentSubmitModal';
import {clearAssignmentDraft,readAssignmentDraft,readAssignmentDrafts,writeAssignmentDraft} from '../utils/assignmentDraftStorage';
import {getDocFromServer,runTransaction} from 'firebase/firestore';
import {httpsCallable} from 'firebase/functions';
import {uploadBytesResumable} from 'firebase/storage';
jest.mock('../firebaseConfig',()=>({storage:{},db:{}}));
jest.mock('firebase/firestore',()=>({doc:jest.fn(),getDocFromServer:jest.fn(),runTransaction:jest.fn()}));
jest.mock('firebase/functions',()=>({getFunctions:jest.fn(),httpsCallable:jest.fn()}));
jest.mock('firebase/storage',()=>({ref:(_,path)=>({fullPath:path}),uploadBytesResumable:jest.fn()}));
jest.mock('../services/firebase/submissionFiles',()=>({submissionFileHref:url=>url,submissionFileUrl:p=>'https://example.org/'+p}));
jest.mock('../services/firebase/assignmentAccess',()=>({readAssignmentPaper:async()=>({content:'demo',essayQuestions:[{prompt:'One'},{prompt:'Two'}]})}));
jest.mock('./AssignmentAttempts',()=>({AssignmentAttempts:()=>null}));
jest.mock('./CodeClassProblem',()=>()=>null);
jest.mock('./CodeAssignmentResult',()=>()=>null);
jest.mock('./QuestionImages',()=>({QuestionImageGallery:()=>null}));
jest.mock('./PaperRichHtml',()=>()=>null);
jest.mock('./ProtectedPdf/ProtectedPdfViewer',()=>()=>null);
jest.mock('./PublishedRichText',()=>()=>null);
const key='A_S',a='https://example.org/local',b='https://example.org/cloud';
let remote,writes,authorize,finish;
beforeEach(()=>{
 window.matchMedia=()=>({matches:false,addListener(){},removeListener(){}});
 localStorage.clear();writes=[];remote=undefined;
 getDocFromServer.mockImplementation(async()=>({data:()=>remote}));
 runTransaction.mockImplementation((_,callback)=>callback({get:async()=>({data:()=>remote}),set:(_,data)=>{writes.push(data);remote={...remote,...data}}}));
 httpsCallable.mockReturnValue(()=>new Promise(r=>{authorize=()=>r({data:{path:'new.zip'}})}));
 uploadBytesResumable.mockImplementation(()=>Object.assign(new Promise(r=>{finish=()=>r({ref:{fullPath:"new.zip"}})}),{on:()=>()=>{},cancel:jest.fn()}));
});
async function mount(format='file_link_file_upload'){
 let view;
 await act(async()=>{view=render(<StudentSubmitModal open onCancel={()=>{}} studentId="S" assignment={{key:'A',assignmentFormat:format,classId:'C',title:'Demo',dueDate:Date.now()+600000}} onSubmitted={jest.fn()}/>)});
 return view;
}
const link=()=>screen.getByPlaceholderText('https://drive.google.com/...');
async function choose(){await act(async()=>{fireEvent.change(document.querySelector('input[type=file]'),{target:{files:[new File(['abc'],'demo.zip')]}})})}
async function review(){await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}))})}
async function confirm(){await act(async()=>{fireEvent.click(screen.getByText('Nộp chính thức'))})}
test('control: cloud draft restores',async()=>{
 remote={status:'draft',answers:{fileLinkAnswer:b}};await mount();expect(link().value).toBe(b);
});
test('choose the server version when the local draft is stale', async()=>{
 writeAssignmentDraft(key,{savedAt:Date.now()-30000,answers:{fileLinkAnswer:a}});
 remote={status:'draft',answers:{fileLinkAnswer:b},lastSavedAt:new Date().toISOString()};
 await mount();
 await act(async()=>{fireEvent.click(screen.getByText('Dùng bản máy chủ'))});
 expect(link().value).toBe(b);
 expect(writes).toHaveLength(0);
});
test('a failed read locks editing until retry',async()=>{
 remote={status:'draft',answers:{fileLinkAnswer:b}};
 getDocFromServer.mockRejectedValueOnce(new Error('Offline'));
 await mount();
 expect(screen.getByRole('button',{name:'Nộp bài'})).toBeDisabled();
 await act(async()=>{fireEvent.click(screen.getByText('Thử lại'))});
 expect(link().value).toBe(b);
 expect(link()).toBeEnabled();
});
test('wait for upload and submit both answers',async()=>{
 await mount();fireEvent.change(link(),{target:{value:a}});await choose();
 const event=new Event('beforeunload',{cancelable:true});
 window.dispatchEvent(event);
 expect(event.defaultPrevented).toBe(true);
 await act(async()=>authorize());
 expect(screen.getByRole('button',{name:'Nộp bài'})).toBeDisabled();
 await act(async()=>finish());
 await review();await confirm();
 expect(writes.at(-1)).toMatchObject({status:'submitted',answers:{fileLinkAnswer:a,fileUploadAnswer:{fileName:'demo.zip'}}});
});
test('unmount cancels an outstanding upload authorization',async()=>{
 uploadBytesResumable.mockClear();
 const view=await mount();await choose();view.unmount();
 await act(async()=>authorize());
 expect(uploadBytesResumable).not.toHaveBeenCalled();
});
test('a concurrent cloud save blocks submission',async()=>{
 await mount();fireEvent.change(link(),{target:{value:a}});await review();
 remote={status:'draft',answers:{fileLinkAnswer:b},lastSavedAt:new Date().toISOString()};
 await confirm();
 expect(screen.getByText('Có hai phiên bản bài làm')).toBeInTheDocument();
 expect(writes).toHaveLength(0);
});
test('a second tab keeps its edits during confirmation',async()=>{
 await mount();fireEvent.change(link(),{target:{value:a}});await review();
 writeAssignmentDraft(key,{savedAt:Date.now()+10,answers:{fileLinkAnswer:b}});
 await confirm();
 expect(writes).toHaveLength(0);
 expect(readAssignmentDraft(key).answers.fileLinkAnswer).toBe(b);
});

test('two editors retain independent drafts and the learner can recover either copy', async () => {
 const first = await mount(), second = await mount();
 const [left, right] = screen.getAllByPlaceholderText('https://drive.google.com/...');
 fireEvent.change(left, {target:{value:a}});
 fireEvent.change(right, {target:{value:b}});
 first.unmount();
 second.unmount();
 expect(writes).toHaveLength(0);
 await mount();
 expect(screen.getByText('Chọn bản nháp để tiếp tục')).toBeInTheDocument();
 const section = screen.getByText(a).closest('details').parentElement;
 expect(screen.getByText(b)).toBeInTheDocument();
 await act(async () => { fireEvent.click(section.querySelector('button')); });
 expect(link().value).toBe(a);
 await review();
 await confirm();
 expect(writes.at(-1)).toMatchObject({status:'submitted', answers:{fileLinkAnswer:a}});
 expect(readAssignmentDraft(key).answers.fileLinkAnswer).toBe(b);
});

async function openPair() {
 const savedAt = Date.now() - 100;
 writeAssignmentDraft(key, { savedAt, answers: { fileLinkAnswer: a }, base: 0 }, 'left');
 writeAssignmentDraft(key, { savedAt: savedAt - 1, answers: { fileLinkAnswer: b }, base: 0 }, 'right');
 await mount();
 const button = screen.getByText(a).closest('details').parentElement.querySelector('button');
 return { savedAt, chooseLeft: () => act(async () => { fireEvent.click(button); }) };
}

test('choosing a draft just synced by another tab opens that server copy and retains the other draft', async () => {
 const { savedAt, chooseLeft } = await openPair();
 remote = { status: 'draft', lastSavedAt: new Date(savedAt).toISOString(), answers: { fileLinkAnswer: a } };
 clearAssignmentDraft(key, savedAt, 'left');
 await chooseLeft();
 expect(link().value).toBe(a);
 expect(screen.queryByText('Có hai phiên bản bài làm')).toBeNull();
 await review();
 await confirm();
 expect(writes.at(-1)).toMatchObject({ status: 'submitted', answers: { fileLinkAnswer: a } });
 expect(readAssignmentDrafts(key).map(copy => copy.answers.fileLinkAnswer)).toEqual([b]);
});

test('a missing choice requires confirmation even with only one remaining local draft', async () => {
 const { savedAt, chooseLeft } = await openPair();
 clearAssignmentDraft(key, savedAt, 'left');
 await chooseLeft();
 expect(screen.getByText(/Bản vừa chọn đã thay đổi/)).toBeInTheDocument();
 expect(writes).toHaveLength(0);
 await act(async () => { fireEvent.click(screen.getByText('Tiếp tục bản 1')); });
 expect(link().value).toBe(b);
});

test('choosing a different server revision explicitly never deletes an unselected draft', async () => {
 const { savedAt, chooseLeft } = await openPair();
 clearAssignmentDraft(key, savedAt, 'left');
 remote = { status: 'draft', lastSavedAt: new Date(savedAt + 10).toISOString(), answers: { fileLinkAnswer: a } };
 await chooseLeft();
 expect(screen.getByText(/Bản vừa chọn đã thay đổi/)).toBeInTheDocument();
 await act(async () => { fireEvent.click(screen.getByText('Dùng bản máy chủ')); });
 expect(link().value).toBe(a);
 expect(readAssignmentDraft(key).answers.fileLinkAnswer).toBe(b);
});

test('quick sequential reopens keep only the latest local edit before sync', async () => {
 const first = await mount();
 fireEvent.change(link(), {target:{value:a}});
 first.unmount();
 const second = await mount();
 expect(link().value).toBe(a);
 fireEvent.change(link(), {target:{value:b}});
 second.unmount();
 expect(writes).toHaveLength(0);
 expect(readAssignmentDrafts(key)).toHaveLength(1);
 await mount();
 expect(screen.queryByText('Chọn bản nháp để tiếp tục')).toBeNull();
 expect(link().value).toBe(b);
});

test('a source modified in another tab at the same timestamp is preserved', async () => {
 const savedAt = Date.now() - 100;
 writeAssignmentDraft(key, { savedAt, answers: {fileLinkAnswer:a} }, 'left');
 await mount();
 writeAssignmentDraft(key, { savedAt, answers: {fileLinkAnswer:b} }, 'left');
 fireEvent.change(link(), {target:{value:'https://example.org/third'}});
 expect(readAssignmentDrafts(key)).toHaveLength(2);
 await review();
 await confirm();
 expect(writes).toHaveLength(0);
 expect(readAssignmentDrafts(key).find(copy => copy.owner === 'left').answers.fileLinkAnswer).toBe(b);
});

test('failed local save keeps the last recoverable copy', async () => {
 writeAssignmentDraft(key, {savedAt: Date.now()-100, answers: {fileLinkAnswer:a}});
 await mount();
 const storage = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('full'); });
 try {
   await act(async () => { fireEvent.change(link(), {target:{value:b}}); });
   expect(readAssignmentDraft(key).answers.fileLinkAnswer).toBe(a);
 } finally { storage.mockRestore(); }
});

test('a later editor must not replace the draft of an editor that is still open', async () => {
 const first = await mount();
 await act(async () => { fireEvent.change(link(), { target: { value: a } }); });
 const second = await mount();
 const inputs = screen.getAllByPlaceholderText('https://drive.google.com/...');
 await act(async () => { fireEvent.change(inputs[1], { target: { value: b } }); });
 first.unmount();
 second.unmount();
 expect(readAssignmentDrafts(key).map(copy => copy.answers.fileLinkAnswer).sort()).toEqual([a,b].sort());
});
