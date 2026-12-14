// Each segment is a complete recording, not an arbitrary timeslice of a WebM file.
// A playlist preserves segment timestamps and gaps; no invalid concatenation.
export class RollingRecorder {
    constructor(stream, { seconds = 30, onError = () => {}, onPart = () => {} } = {}) {
        this.stream = stream; this.seconds = seconds; this.onError = onError; this.onPart = onPart;
        this.parts = []; this.stopped = false; this.bytes = 0;
    }
    start() {
        const mime = ['video/webm;codecs=vp8','video/webm','video/mp4'].find(t => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
        if (!mime) { this.onError('Trình duyệt không hỗ trợ ghi hình WebM/MP4.'); return false; }
        this.mime = mime; this.next(); return true;
    }
    next() {
        if (this.stopped) return;
        const chunks = [], from = Date.now();
        try {
            // Only video tracks; never capture audio or stop the shared tracks.
            const recorder = new MediaRecorder(new MediaStream(this.stream.getVideoTracks()), { mimeType: this.mime, videoBitsPerSecond: 350000 });
            this.recorder = recorder;
            recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
            recorder.onerror = () => { this.onError('Không ghi được video; kiểm tra tài nguyên trình duyệt.'); this.stop(); };
            recorder.onstop = () => {
                clearTimeout(this.timer);
                if (this.stopped) return;
                const to = Date.now(), blob = new Blob(chunks, { type: this.mime.split(';')[0] });
                if (blob.size && blob.size <= 3 * 1024 * 1024 && to - from <= 15000) {
                    const part = { blob, from, to, mime: blob.type, id: crypto.randomUUID() };
                    this.parts.push(part); this.bytes += blob.size;
                    // 5 MB per student, max 45 MB for the nine active buffers.
                    while (this.parts.length && (this.parts[0].from < to - this.seconds * 1000 || this.bytes > 5 * 1024 * 1024)) this.bytes -= this.parts.shift().blob.size;
                    this.onPart(part);
                } else this.onError('Đã bỏ đoạn quá lớn hoặc bị gián đoạn; bộ đệm có khoảng trống.');
                this.next();
            };
            recorder.start(); this.timer = setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 5000);
        } catch (e) { this.onError(e.message || 'Không khởi tạo được ghi hình.'); this.stop(); }
    }
    snapshot(from, to) { return this.parts.filter(p => p.from >= from && p.to <= to); }
    stop({ preserve = false } = {}) {
        this.stopped = true; clearTimeout(this.timer);
        if (this.recorder?.state !== 'inactive') { try { this.recorder?.stop(); } catch {} }
        if (!preserve) { this.parts = []; this.bytes = 0; }
    }
}
