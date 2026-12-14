// A separate document keeps the preview's scripts out of the application's CSP.
export function loadCodeFrame(frame, html) {
    function ready(event) {
        if (event.source !== frame.contentWindow || event.origin !== 'null' ||
            event.data?.type !== 'codeclass-frame' || !event.ports?.[0]) return;
        dispose();
        event.ports[0].postMessage(html);
        event.ports[0].close();
    }
    function dispose() {
        window.removeEventListener('message', ready);
    }
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    window.addEventListener('message', ready);
    frame.src = '/codeclass/frame.html';
    return dispose;
}
