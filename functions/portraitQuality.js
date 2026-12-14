// Only the face detector is loaded. No embeddings, identity or demographic models.
let ready;
async function model() {
  const api = require('@vladmandic/face-api/dist/face-api.node-wasm.js');
  if (!(await api.tf.setBackend('wasm'))) throw Error('Backend unavailable');
  await api.nets.tinyFaceDetector.loadFromDisk(
    require('node:path').dirname(require.resolve('@vladmandic/face-api/model/tiny_face_detector_model.bin')),
  );
  return api;
}
exports.analyze = async (bytes) => {
  const {
    width: w,
    height: h,
    data,
  } = require('jpeg-js').decode(bytes, { maxResolutionInMP: 2, maxMemoryUsageInMB: 48, tolerantDecoding: false });
  const retry = (message) => ({ kind: 'retake', message });
  const check = (message) => ({ kind: 'manual', message });
  if (Math.min(w, h) < 160) return retry('Em hãy chọn ảnh lớn hơn để nhìn rõ khuôn mặt nhé.');
  const api = await (ready ||= model().catch((e) => {
    ready = null;
    throw e;
  }));
  const rgb = new Int32Array(w * h * 3);
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = 4 * i;
    rgb[3 * i] = data[j];
    rgb[3 * i + 1] = data[j + 1];
    rgb[3 * i + 2] = data[j + 2];
    gray[i] = (data[j] * 3 + data[j + 1] * 6 + data[j + 2]) / 10;
  }
  const tensor = api.tf.tensor3d(rgb, [h, w, 3], 'int32');
  try {
    const detect = (inputSize) =>
      api.detectAllFaces(tensor, new api.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.32 }));
    const faces = await detect(320);
    if (!faces.length)
      return retry('Chưa thấy rõ khuôn mặt. Em thử nhìn thẳng, bỏ vật che mặt và chọn nơi đủ sáng nhé.');
    if (faces.length > 1) return retry('Có thể ảnh có nhiều người. Em hãy chọn ảnh chỉ có mình em nhé.');
    const { box: b, score } = faces[0];
    if (b.width < w * 0.24) return retry('Mặt hơi xa. Em thử chụp gần hơn một chút nhé.');
    let sum = 0,
      edges = 0,
      count = 0;
    for (let y = Math.max(1, Math.ceil(b.y)); y < Math.min(h - 1, b.bottom); y++)
      for (let x = Math.max(1, Math.ceil(b.x)); x < Math.min(w - 1, b.right); x++) {
        const i = y * w + x;
        sum += gray[i];
        count++;
        edges += Math.abs(4 * gray[i] - gray[i - w] - gray[i + w] - gray[i - 1] - gray[i + 1]);
      }
    if (!count || sum / count < 48 || sum / count > 220)
      return retry('Em thử chụp ở nơi có ánh sáng đều, tránh ngược sáng nhé.');
    if (edges / count < 3) return retry('Ảnh có vẻ mờ. Em thử lấy nét lại trước khi chụp nhé.');
    if (
      score < 0.92 ||
      b.width < w * 0.35 ||
      b.x < 0.04 * w ||
      b.right > 0.96 * w ||
      b.y < 0.04 * h ||
      b.bottom > 0.96 * h ||
      edges / count < 7 ||
      Math.abs((b.x + b.width / 2) / w - 0.5) > 0.15
    )
      return check('Cần xem lại độ rõ và khung hình.');
    const second = await detect(384);
    if (second.length !== 1 || second[0].score < 0.9) return check('Hai lần kiểm tra chưa đồng nhất.');
    return { kind: 'pass', message: 'Phát hiện một khuôn mặt rõ, đủ sáng và nằm giữa khung hình.' };
  } finally {
    tensor.dispose();
  }
};
