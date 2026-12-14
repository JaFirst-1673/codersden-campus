import { randomUUID } from 'crypto';
import { prepareCodeProblems, codeProblemStarter, validateCodeProblems } from './codeProblem';

Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID } });

test('gives same-title questions distinct Vietnamese slugs, preserves edits, and gives copies new slugs', () => {
    const [first, second] = prepareCodeProblems([{ title: 'Đôi bạn cùng tiến' }, { title: 'Đôi bạn cùng tiến' }]);
    expect(first.slug).toMatch(/^doi-ban-cung-tien-[0-9a-f-]{36}$/);
    expect(first.slug).not.toBe(second.slug);
    expect(prepareCodeProblems([{ ...first, title: 'Tên mới' }])[0].slug).toBe(first.slug);
    expect(prepareCodeProblems([first], { copy: true })[0].slug).not.toBe(first.slug);
    expect(prepareCodeProblems([first, { ...first }])[1].slug).not.toBe(first.slug);
});

test('uses starter code for the first allowed language and blocks draft publication', () => {
    expect(codeProblemStarter({ languages: ['cpp'], starterCode: 'old', starterCodes: { cpp: 'new' } })).toEqual({ cpp: 'new' });
    expect(codeProblemStarter({ starterCode: 'old' })).toEqual({ python: 'old' });
    expect(() => validateCodeProblems([{ published: false }])).toThrow('trạng thái nháp');
});

test('one language for all items and grading feedback ignores empty legacy files',()=>{
    const {lockCodePaper,paperLanguage,submissionCodeText,submittedSource}=require('./codeProblem');
    const items=[{title:'A',languages:['python','cpp']},{title:'B',languages:['python']}];
    const locked=lockCodePaper(items,'cpp');
    expect(paperLanguage(locked)).toBe('cpp');
    expect(paperLanguage(items)).toBeUndefined();
    expect(()=>lockCodePaper(items,undefined)).toThrow('Chọn ngôn ngữ');
    expect(locked.map(x=>x.languages)).toEqual([['cpp'],['cpp']]);
    expect(submittedSource(locked[0],{python:'print(2)'}).code).toBe('');
    expect(submissionCodeText(locked,{codeFiles:[{fileName:'main.py',content:''}],codeAnswers:[{python:'stale',cpp:'int main(){}'}]}))
        .toBe('Bài 1 · main.cpp\nint main(){}');
    expect(submissionCodeText(locked,{codeAnswers:[{python:'print(2)'}]})).toContain('print(2)');
});
