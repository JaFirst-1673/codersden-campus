import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent,render,screen } from '@testing-library/react';
import AdvancedRules from './AdvancedRules';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
test('simulation is read-only and saving recording requires a separate explicit action',async()=>{
    Object.defineProperty(global,'crypto',{configurable:true,value:{randomUUID:()=> 'rule'}});
    const simulate=jest.fn(()=>[{studentId:'s',reason:'Chưa có hình'}]);monitoringApi.mockResolvedValue({});
    render(<AdvancedRules examId="exam" students={[{studentId:'s',displayName:'An'}]} simulate={simulate} onSaved={jest.fn()}/>);
    fireEvent.click(screen.getByText('Thử quy tắc trên dữ liệu hiện tại'));
    expect(monitoringApi).not.toHaveBeenCalled();expect(screen.getByRole('status')).toHaveTextContent('Thử nghiệm: 1');
    fireEvent.click(screen.getByLabelText(/Đề nghị ghi hình/));
    fireEvent.click(screen.getByText('Lưu quy tắc')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam','configureAdvanced',expect.objectContaining({config:expect.objectContaining({recording:true}),operationId:'rule'}));
});
