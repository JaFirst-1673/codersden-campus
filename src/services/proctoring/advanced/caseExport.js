import { monitoringApi } from '../monitoringApi';
export function decodeBytes(base64) { return Uint8Array.from(atob(base64), c=>c.charCodeAt(0)); }
export async function sha256(bytes) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join(''); }
export async function exportCase(examId, record) {
    const JSZip = (await import('jszip')).default, zip = new JSZip();
    const manifest = { examId, ...record, exportedAt: new Date().toISOString(), files: [], failures: [], note: 'Quan sát hỗ trợ xem xét, không tự kết luận gian lận. Video là các đoạn riêng; xem mốc from/to để nhận biết khoảng trống. Hash kiểm tra file xuất, không chứng minh nội dung là sự thật.' };
    if ((record.items || []).reduce((sum,item) => sum + (item.size || 0),0) > 64*1024*1024) throw new Error('Các video vượt 64 MB; tạo hồ sơ nhỏ hơn để xuất trên trình duyệt.');
    for (const item of record.items || []) {
        const [category,id] = item.ref.split('/');
        if (category === 'events') {
            const images = [
                { path: item.imagePath, name: `images/${id}.jpg`, capturedAt: item.capturedAt },
                { path: item.screenImagePath, name: `images/${id}-screen.jpg`, capturedAt: item.screenCapturedAt, frame: 'screen' },
            ];
            for (const { path, name, capturedAt, frame } of images) {
                if (!path) continue;
                try {
                    const file = await monitoringApi(examId, 'image', { eventId: id, ...(frame ? { frame } : {}) });
                    const bytes = decodeBytes(file.image);
                    zip.file(name, bytes);
                    manifest.files.push({ ref: item.ref, name, sha256: await sha256(bytes), capturedAt });
                } catch (e) { manifest.failures.push({ ref: item.ref, name, error: e.message }); }
            }
            continue;
        }
        try {
            let bytes, name;
            if (category === 'clips') {
                const file = await monitoringApi(examId,'clipData',{ clipId:id }); bytes=decodeBytes(file.base64);
                if (await sha256(bytes) !== file.sha256) throw new Error('Hash video không khớp');
                name=`video/${id}.${file.mime === 'video/mp4' ? 'mp4':'webm'}`;
            }
            if (bytes) { zip.file(name,bytes); manifest.files.push({ ref:item.ref,name,sha256:await sha256(bytes),from:item.from,to:item.to }); }
        } catch(e) { manifest.failures.push({ ref:item.ref,error:e.message }); }
    }
    zip.file('manifest.json',JSON.stringify(manifest,null,2));
    zip.file('README.txt','Hồ sơ sự việc\nĐọc manifest.json để đối chiếu mốc thời gian, ghi chú và danh sách tệp.\nMở từng đoạn trong video theo thời gian from; không nối nhị phân các file.\nCác mục failures là tệp chưa tải được; bản xuất này không đầy đủ nếu danh sách đó có nội dung.');
    const blob=await zip.generateAsync({type:'blob'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`ho-so-${examId}-${record.createdAt}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    return manifest;
}
