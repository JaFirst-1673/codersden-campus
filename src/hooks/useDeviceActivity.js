import { useEffect } from 'react';

export function useDeviceActivity(mode) {
    useEffect(() => {
        if (!mode) return;
        const notify = value => window.dispatchEvent(new CustomEvent('campus-study-mode', { detail: value }));
        notify(mode);
        return () => notify('idle');
    }, [mode]);
}
