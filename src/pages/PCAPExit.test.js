import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import PCAPPracticePage from './PCAPPracticePage';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({db:{}}));
jest.mock('../context/UserContext', () => {
    const model = { userData:{auth:{uid:'sample'}}, allUsers:[], allClasses:[], hasRole:()=>false };
    return { useAuth:()=>model };
});
jest.mock('../hooks/usePcapClock', () => () => () => 0);
jest.mock('../utils/pcapTheoryStore', () => ({useTheory:()=>({theory:{}})}));
jest.mock('firebase/functions', () => ({
    getFunctions:()=>({}),
    httpsCallable:()=>async()=>({data:{eligible:true,rows:[
        {key:'sample',type:'mc',loCode:'PCAP-31-03-1.1',question:'Import',options:['A','B']}
    ]}})
}));
jest.mock('firebase/firestore', () => ({
    doc:()=>({}), onSnapshot:(_doc, callback)=>{
        callback({exists:()=>true, data:()=>({verifiedModules:{1:{practice:{questionIds:['sample']}}}})});
        return ()=>{};
    }
}));
function Location(){return <output aria-label="Đường dẫn">{useLocation().search}</output>;}
test('leaving a restored practice session closes the questions and keeps the module', async()=>{
    window.matchMedia=()=>({matches:false,addListener:jest.fn(),removeListener:jest.fn()});
    render(<MemoryRouter initialEntries={['/pcap-practice?module=1&mode=practice&q=0']}><PCAPPracticePage/><Location/></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button',{name:/Lưu và thoát/}));
    expect(screen.getByLabelText('Đường dẫn').textContent).toBe('?module=1');
    expect(screen.queryByRole('button',{name:/Lưu và thoát/})).not.toBeInTheDocument();
});
