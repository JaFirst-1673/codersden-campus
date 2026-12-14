import { useEffect, useState } from 'react';

export default function useLessonTime() {
    const [time, setTime] = useState(Date.now);
    useEffect(() => {
        let timer;
        const refresh = () => {
            clearTimeout(timer);
            const now = Date.now();
            setTime(now);
            timer = setTimeout(refresh, 60000 - now % 60000);
        };
        refresh();
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    return time;
}
