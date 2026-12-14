import { loadCodeFrame } from './frame';

test('only the assigned opaque frame receives the document once', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const dispose = loadCodeFrame(frame, '<p>preview</p>');
    const port = { postMessage: jest.fn(), close: jest.fn() };
    const signal = (source, origin) => window.dispatchEvent(new MessageEvent('message', {
        source, origin, data: { type: 'codeclass-frame' }, ports: [port],
    }));
    try {
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
        expect(frame.referrerPolicy).toBe('no-referrer');
        signal(window, 'null');
        signal(frame.contentWindow, window.location.origin);
        expect(port.postMessage).not.toHaveBeenCalled();
        signal(frame.contentWindow, 'null');
        signal(frame.contentWindow, 'null');
        expect(port.postMessage).toHaveBeenCalledWith('<p>preview</p>');
        expect(port.postMessage).toHaveBeenCalledTimes(1);
        expect(port.close).toHaveBeenCalledTimes(1);
    } finally {
        dispose();
        frame.remove();
    }
});
