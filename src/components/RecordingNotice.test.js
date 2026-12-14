import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent,render,screen } from '@testing-library/react';
import RecordingNotice from './RecordingNotice';
test('does not consent automatically; explicitly shows scope and preserves failure feedback',async()=>{
    const consent=jest.fn().mockRejectedValueOnce(new Error('Hãy kết nối trước')).mockResolvedValue({});
    const inbox={advanced:{recording:true,preSeconds:60,revision:'v'},setRecordingConsent:consent};
    const {rerender}=render(<RecordingNotice inbox={inbox}/>);
    expect(consent).not.toHaveBeenCalled();expect(screen.getByText(/60 giây trước/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Tôi đồng ý ghi hình theo sự kiện')); await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy kết nối trước');
    rerender(<RecordingNotice inbox={{...inbox,recordingConsent:{accepted:true,revision:'v'}}}/>);
    fireEvent.click(screen.getByText('Dừng cho phép ghi mới')); await settle();
    expect(consent).toHaveBeenLastCalledWith(false,'v');
});
