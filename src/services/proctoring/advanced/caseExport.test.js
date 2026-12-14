import { exportCase } from './caseExport';
import { monitoringApi } from '../monitoringApi';
jest.mock('../monitoringApi');
const mockFiles={};
jest.mock('jszip',()=>({__esModule:true,default:class{file(name,body){mockFiles[name]=body;}async generateAsync(){return new Blob(['zip']);}}}));
test('export records missing attachments instead of silently claiming a complete case',async()=>{
    monitoringApi.mockRejectedValue(new Error('Không tải được ảnh'));
    URL.createObjectURL=jest.fn(()=> 'blob:zip');URL.revokeObjectURL=jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});jest.useFakeTimers();
    const result=await exportCase('exam',{createdAt:1,items:[{ref:'events/e',imagePath:'private.jpg'}]});
    expect(result.failures).toEqual([{ref:'events/e',name:'images/e.jpg',error:'Không tải được ảnh'}]);
    expect(JSON.parse(mockFiles['manifest.json']).failures).toHaveLength(1);
    jest.runOnlyPendingTimers();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:zip');
    jest.useRealTimers();jest.restoreAllMocks();
});
