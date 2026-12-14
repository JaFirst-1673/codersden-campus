import { useEffect, useRef } from 'react';
import { isProtectedPaperMedia, resolvePaperMedia } from '../services/firebase/paperMedia';

export default function PaperRichHtml({ html, mediaScope, mediaId, ...props }) {
    const root = useRef(null);
    useEffect(() => {
        const element = root.current;
        const template = document.createElement('template');
        template.innerHTML = html || '';
        const releases = [];
        const lifetime = new AbortController();
        for (const item of template.content.querySelectorAll('img[src], a[href]')) {
            const attribute = item.tagName === 'IMG' ? 'src' : 'href';
            const value = item.getAttribute(attribute);
            if (!isProtectedPaperMedia(value)) continue;
            item.removeAttribute(attribute);
            resolvePaperMedia(value, mediaScope, mediaId).then(image => {
                if (lifetime.signal.aborted) { image.release(); return; }
                releases.push(image.release);
                item.setAttribute(attribute, image.src);
            }).catch(() => { item.title = 'Không tải được ảnh.'; });
        }
        element.replaceChildren(template.content);
        return () => {
            lifetime.abort();
            releases.forEach(release => release());
        };
    }, [html, mediaScope, mediaId]);
    return <div ref={root} {...props} />;
}
