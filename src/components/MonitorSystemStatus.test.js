import { queryMarkup } from '../testUtils/markup';
import React from 'react';
import {fireEvent,render,screen} from '@testing-library/react';
import MonitorSystemStatus from './MonitorSystemStatus';
test('deduplicates errors into one status without claiming zero streams is connected',()=>{
 const retry=jest.fn();const {container,rerender}=render(<MonitorSystemStatus issues={['Server failure','Server failure','Signal down']} onRetry={retry}/>);
 expect(screen.getByText('2 mục cần kiểm tra · Chi tiết')).toBeInTheDocument();expect(queryMarkup(container, '.em-live-dot')).toBeNull();
 fireEvent.click(screen.getByText('2 mục cần kiểm tra · Chi tiết'));fireEvent.click(screen.getByText('Thử đồng bộ lại'));expect(retry).toHaveBeenCalledTimes(1);
 rerender(<MonitorSystemStatus issues={[]} loaded/>);
 expect(screen.getByText('Dữ liệu đã đồng bộ')).toBeInTheDocument();expect(screen.queryByText('Server failure')).toBeNull();
});
