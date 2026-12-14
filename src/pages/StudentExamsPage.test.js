import React from 'react';
import {render,screen,act,fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import StudentExamsPage from './StudentExamsPage';
import {readExamPaper} from '../services/firebase/examAccess';
jest.mock('react-router-dom',()=>{global.TextEncoder=require('util').TextEncoder;return jest.requireActual('react-router')});
jest.mock('../services/firebase/examAccess',()=>({readExamPaper:jest.fn()}));
jest.mock('../components/ClassClosureNotice',()=>()=>null);
jest.mock('../hooks/useLearnerStudy',()=>({
 useLearnerIdentity:()=>({studentId:'fixture',allClasses:[],parentView:false}),
 useLearnerWork:()=>({items:[{key:'abc',title:'Demo'}],results:new Map([['abc',{status:'graded',isPublished:true,score:6.550000000000001}]])})
}));

jest.mock('../components/ExamResultModal', () => () => <div>Kết quả đã tải</div>);

test.each(['Xem điểm', 'Thử lại'])('retries a failed score read via %s without a route change', async label => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    readExamPaper.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({});
    await act(async () => {
        render(<MemoryRouter initialEntries={['/exams']}><StudentExamsPage /></MemoryRouter>);
    });
    expect(screen.getByText(/6,55/)).toBeVisible();
    fireEvent.click(screen.getByText('Xem điểm'));
    expect(await screen.findByText('Chưa tải được kết quả bài thi')).toBeVisible();
    fireEvent.click(screen.getByText(label));
    expect(await screen.findByText('Kết quả đã tải')).toBeVisible();
    expect(readExamPaper).toHaveBeenCalledTimes(2);
});

test('missing exam score link has a way back to the list', () => {
    render(<MemoryRouter initialEntries={['/exams?examReviewId=missing']}><StudentExamsPage /></MemoryRouter>);
    expect(screen.getByText(/Không thể mở kết quả/)).toBeVisible();
    fireEvent.click(screen.getByText('Về danh sách'));
    expect(screen.queryByText(/Không thể mở kết quả/)).toBeNull();
});
