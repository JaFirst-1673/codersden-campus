import React, { forwardRef, useEffect, useState } from 'react';
import { Avatar } from 'antd';

const sessions = new WeakMap();

async function fetchPortrait(url) {
    const [{ auth }, { getFunctions, httpsCallable }] = await Promise.all([
        import('../../firebaseConfig'), import('firebase/functions'),
    ]);
    const user = auth.currentUser;
    if (!user) return undefined;
    if (!sessions.has(user)) sessions.set(user, new Map());
    const cache = sessions.get(user);
    const previous = cache.get(url);
    if (!previous || previous.until < Date.now()) {
        const image = httpsCallable(getFunctions(), 'readProfileImage')({ url })
            .then(({ data }) => data.image)
            .catch(error => { cache.delete(url); throw error; });
        cache.set(url, { image, until: Date.now() + 60000 });
    }
    const image = await cache.get(url).image;
    return auth.currentUser === user ? image : undefined;
}

export function usePortrait(src) {
    const [photo, setPhoto] = useState(null);
    const protectedUrl = typeof src === 'string' &&
        /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/profile-avatars(?:%2f|\/)/i.test(src);
    useEffect(() => {
        if (!protectedUrl) return undefined;
        let active = true;
        fetchPortrait(src).then(image => {
            if (active) setPhoto({ src, image });
        }).catch(() => { if (active) setPhoto(null); });
        return () => { active = false; };
    }, [src, protectedUrl]);
    if (!protectedUrl) return src;
    return photo?.src === src ? photo.image : undefined;
}

export function PortraitImage({ src, alt, ...props }) {
    const image = usePortrait(src);
    return image ? <img {...props} src={image} alt={alt} /> : null;
}

const CampusAvatar = forwardRef(({ src, ...props }, ref) => {
    const image = usePortrait(src);
    return <Avatar {...props} ref={ref} src={image} />;
});
export default CampusAvatar;
