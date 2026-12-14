import { getMarkup } from '../testUtils/markup';
import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import QuestionImages,{QuestionImageGallery} from './QuestionImages';
import {uploadBytes} from 'firebase/storage';
import {finalizePaperUpload} from '../services/firebase/paperMedia';
const scriptScheme = 'javascript';
jest.mock('../firebaseConfig',()=>({storage:{}}));
jest.mock('firebase/storage',()=>({ref:jest.fn(()=>({})),uploadBytes:jest.fn()}));
jest.mock('../services/firebase/paperMedia',()=>({isProtectedPaperMedia:()=>false,finalizePaperUpload:jest.fn()}));
jest.mock('antd',()=>({Button:({children,onClick})=><button onClick={onClick}>{children}</button>,Image:({src,alt})=><img src={src} alt={alt}/>,message:{error:jest.fn()}}));
test('uploads image as a URL without embedding image bytes in exam document',async()=>{
 global.crypto = {randomUUID:()=> 'unique'};uploadBytes.mockResolvedValue({});finalizePaperUpload.mockResolvedValue('https://example.org/image.png');const change=jest.fn();
 const {container}=render(<QuestionImages onChange={change}/>);
 fireEvent.change(getMarkup(container, 'input[type=file]'),{target:{files:[new File(['png'],'diagram.png',{type:'image/png'})]}});
 await waitFor(()=>expect(change).toHaveBeenCalledWith([{url:'https://example.org/image.png',alt:'diagram.png',width:220}]));
});
test('image clicks neither select an answer nor trigger a surrounding label',()=>{
 const choose=jest.fn();render(<div onClick={choose}><QuestionImageGallery images={[{url:'https://example.org/a.png',alt:'Option A'}]}/></div>);
 fireEvent.click(screen.getByAltText('Option A'));expect(choose).not.toHaveBeenCalled();
});
test('does not render unsafe image URLs',()=>{
 render(<QuestionImageGallery images={[{url:`${scriptScheme}:alert(1)`,alt:'unsafe'}]}/>);expect(screen.queryByRole('img')).toBeNull();
});
