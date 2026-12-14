import '../styles/examAuthoring.css';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Button, message } from 'antd';
import { ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../firebaseConfig';
import { finalizePaperUpload, isProtectedPaperMedia, resolvePaperMedia } from '../services/firebase/paperMedia';

function PaperImage({ url, alt, gallery, width }) {
    const protectedImage = isProtectedPaperMedia(url);
    const [loaded, setLoaded] = useState(null);
    useEffect(() => {
        if (!protectedImage) return undefined;
        let active = true;
        let release;
        resolvePaperMedia(url).then(image => {
            if (!active) { image.release(); return; }
            release = image.release;
            setLoaded({ url, src: image.src });
        }).catch(() => { if (active) setLoaded({ url, error: true }); });
        return () => { active = false; release?.(); };
    }, [url, protectedImage]);
    const src = protectedImage ? (loaded?.url === url ? loaded.src : null) : url;
    if (!src) return loaded?.url === url && loaded.error ? <small>Không tải được ảnh.</small> : null;
    if (!gallery) return <img src={src} alt={alt} />;
    return <Image src={src} alt={alt || 'Hình minh họa'} width={width || 220}
        preview={{ getContainer: () => gallery.current?.closest('dialog[open]') || document.body }}
        style={{ maxWidth: '100%', objectFit: 'contain', maxHeight: 320 }} />;
}

export function QuestionImageGallery({ images = [] }) {
    const gallery = useRef(null);
    const visible = images.filter(image => /^https:\/\//.test(image.url || '') || isProtectedPaperMedia(image.url));
    if (!visible.length) return null;
    return <div ref={gallery} className="question-image-gallery" onClick={e => { e.stopPropagation(); e.preventDefault(); }} onMouseDown={e => e.stopPropagation()}>
        {visible.map(image => <PaperImage key={image.url} {...image} gallery={gallery} />)}
    </div>;
}
export default function QuestionImages({value = [], onChange}) {
    const [busy,setBusy]=useState(false); const input=useRef(); const latest=useRef(value);latest.current=value;
    async function upload(files) {
        if(busy) return;
        if(value.length + files.length > 6){message.error('Tối đa 6 ảnh mỗi mục.');return;}
        if(files.some(f=>!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>5*1024*1024)){message.error('Chọn PNG, JPG, WebP hoặc GIF tối đa 5 MB/ảnh.');return;}
        setBusy(true);
        try {
            const added=[];
            for(const file of files){const target=ref(storage,`exam-question-images/${auth?.currentUser?.uid}/${crypto.randomUUID()}`);await uploadBytes(target,file,{contentType:file.type,cacheControl:'private, no-store'});added.push({url:await finalizePaperUpload(target),alt:file.name,width:220});}
            onChange([...latest.current,...added]);
        }catch{message.error('Chưa tải được ảnh. Kiểm tra mạng và thử lại.');}finally{setBusy(false);}
    }
    return <div className="question-image-field" data-uploading={busy} tabIndex={0} onPaste={e=>{const files=[...e.clipboardData.files];if(files.length){e.preventDefault();upload(files);}}}>
        <input ref={input} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={e=>{upload([...e.target.files]);e.target.value='';}} />
        <Button size="small" loading={busy} onClick={()=>input.current.click()}>Thêm ảnh</Button> <small>Bấm vùng này rồi dán ảnh · tối đa 5 MB</small>
        {value.map((img,i)=><div key={img.url} className="question-image-edit"><PaperImage {...img} /><input aria-label={`Mô tả ảnh ${i+1}`} value={img.alt} onChange={e=>onChange(value.map((x,j)=>i===j?{...x,alt:e.target.value}:x))}/><select aria-label={`Kích thước ảnh ${i+1}`} value={img.width} onChange={e=>onChange(value.map((x,j)=>i===j?{...x,width:Number(e.target.value)}:x))}><option value={140}>Nhỏ</option><option value={220}>Vừa</option><option value={400}>Lớn</option></select><Button size="small" danger disabled={busy} onClick={()=>onChange(value.filter((_,j)=>j!==i))}>Xóa ảnh</Button></div>)}
    </div>;
}
