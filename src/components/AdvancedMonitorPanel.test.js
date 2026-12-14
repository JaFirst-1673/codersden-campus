import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent,render,screen,within } from '@testing-library/react';
import AdvancedMonitorPanel from './AdvancedMonitorPanel';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { exportCase } from '../services/proctoring/advanced/caseExport';
jest.mock('../services/proctoring/monitoringApi');
jest.mock('../services/proctoring/advanced/caseExport');
jest.mock('antd',()=>({Modal:({open,children,title})=>open?<section><h2>{title}</h2>{children}</section>:null}));
beforeEach(()=>{
    Object.defineProperty(global,'crypto',{configurable:true,value:{randomUUID:()=> 'case1'}});
    monitoringApi.mockImplementation(async(_,action)=> action==='advancedTimeline'?{items:[{id:'o',ref:'observations/o',category:'observations',studentIds:['s'],studentId:'s',time:Date.now(),details:'Đổi đáp án câu 1'},{id:'m',ref:'messages/m',category:'messages',studentIds:['t'],studentId:'t',time:Date.now(),text:'Tin riêng'}]}:action==='listCases'?{cases:[]}:action==='saveCase'?{title:'Hồ sơ',items:[],refs:['observations/o']}:{});
    exportCase.mockResolvedValue({failures:[]});
});
test('filters and compares students then saves selected references and exports evidence explicitly',async()=>{
    render(<AdvancedMonitorPanel examId="exam" students={[{studentId:'s',displayName:'An'},{studentId:'t',displayName:'Bình'}]} selectedStudentId="s" desk={{loaded:true}} advanced={{simulate:()=>[]}} onClose={jest.fn()} onView={jest.fn()}/>);
    await settle();
    expect(screen.getByText(/An · Đổi đáp án câu 1/)).toBeInTheDocument();expect(screen.queryByText(/Bình · Tin riêng/)).toBeNull();
    fireEvent.click(screen.getByLabelText('Bình'));fireEvent.click(screen.getByLabelText('Đối chiếu song song'));
    expect(screen.getByText(/Bình · Tin riêng/)).toBeInTheDocument();
    const row=screen.getByText((_, el) => el.textContent.includes('An · Đổi đáp án câu 1'), {selector:'.em-timeline-row'});fireEvent.click(within(row).getByLabelText('Chọn'));
    fireEvent.change(screen.getByLabelText('Tiêu đề hồ sơ'),{target:{value:'Cần xem lại'}});
    fireEvent.click(screen.getByText('Lưu hồ sơ & xuất ZIP')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam','saveCase',expect.objectContaining({refs:['observations/o'],title:'Cần xem lại',caseId:'case1'}));
    expect(exportCase).toHaveBeenCalledTimes(1);
});
