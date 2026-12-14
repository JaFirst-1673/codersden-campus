import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ReviewEvidence from './ReviewEvidence';
import {reviewEvidence} from '../utils/reviewEvidence';

test('the four result views and reload do not submit the evaluation',()=>{
    const reload=jest.fn(), save=jest.fn(e=>e.preventDefault());
    const data=reviewEvidence({dailyRecords:[{buoi:1,attendance:'excused'}],
        gradeList:[{type:'BTVN',score:0,title:'Lập trình'},{type:'Bài thi',score:null,title:'Bài cuối'}],
        finalSummary:{weights:{cap:55},capstone:null}},false);
    render(<form onSubmit={save}><ReviewEvidence data={data} reload={reload}/></form>);
    expect(screen.getByText('Vắng có phép')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:/Bài tập/}));
    expect(screen.getByText('Lập trình')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:/Bài thi/}));
    expect(screen.getByText('Lần 1 · Bài cuối')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Đồ án'}));
    expect(screen.getByText(/Chưa có chi tiết/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Tải lại điểm'}));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
});
