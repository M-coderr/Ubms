// Face recognition helpers shared by the gate kiosk and the registration
// screen. Runs entirely in the browser with lib/face (face-api, MIT): no photo
// or face data is sent anywhere except to the uBMS server.
(function () {
  'use strict';
  const MODEL_URL = '/lib/face';
  let loading = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[data-src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src; s.dataset.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.appendChild(s);
    });
  }

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      if (!window.faceapi) await loadScript('/lib/face/face-api.js');
      const fa = window.faceapi;
      // Pass picture sizes to the graphics programs as values instead of
      // building them into each program, so one program serves every size
      // (same results, far fewer programs to build at start-up).
      try { fa.tf.env().set('WEBGL_USE_SHAPES_UNIFORMS', true); } catch (e) { /* older TF */ }
      try { await fa.tf.setBackend('webgl'); } catch (e) { /* falls back to cpu */ }
      await fa.tf.ready();
      await Promise.all([
        fa.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        fa.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        fa.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      return fa;
    })();
    return loading;
  }

  // Before the first detection the graphics chip has to build its programs
  // (on a tablet this took most of the start-up time). prepare() builds them
  // all at once, in parallel, without running anything: about 0.2 s on a PC
  // instead of about 3 s one by one.
  let prepared = null;
  function prepare() {
    if (prepared) return prepared;
    prepared = (async () => {
      const fa = await load();
      const tf = fa.tf;
      if (tf.getBackend() !== 'webgl') return fa;
      const c = blank();
      const outs = [];
      try {
        tf.env().set('ENGINE_COMPILE_ONLY', true);
        for (const inputSize of SIZES) outs.push(await fa.nets.tinyFaceDetector.forward(c, inputSize));
        outs.push(await fa.nets.faceLandmark68Net.forward(c));
        outs.push(await fa.nets.faceRecognitionNet.forward(c));
        tf.env().set('ENGINE_COMPILE_ONLY', false);
        await tf.backend().checkCompileCompletionAsync();
        tf.backend().getUniformLocations();
      } catch (e) {
        /* not supported here: the programs are built on first use instead */
      } finally {
        try { tf.env().set('ENGINE_COMPILE_ONLY', false); } catch (e) {}
        for (const o of outs) { try { o.dispose(); } catch (e) {} }
      }
      return fa;
    })();
    return prepared;
  }

  function blank() {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 160;
    const g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, 160, 160);
    return c;
  }

  // One real run of every step on a blank picture, so the first person at
  // the gate is not kept waiting. Runs while the camera is already showing.
  let warmed = null;
  function warmUp() {
    if (warmed) return warmed;
    warmed = (async () => {
      const fa = await prepare();
      const c = blank();
      for (const inputSize of SIZES) await fa.detectAllFaces(c, new fa.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.5 }));
      await fa.nets.faceLandmark68Net.detectLandmarks(c);
      await fa.computeFaceDescriptor(c);
    })().catch(() => {});
    return warmed;
  }

  // All faces in the frame, each with landmarks and a 128-number descriptor.
  // The detector works best when the face is a certain size in the frame, so
  // it tries a few scales (people stand at different distances from the tablet).
  const SIZES = [320, 224, 416];
  let lastGoodSize = 320;
  async function detectAll(input) {
    const fa = await load();
    const order = [lastGoodSize, ...SIZES.filter(x => x !== lastGoodSize)];
    for (const inputSize of order) {
      const opts = new fa.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.5 });
      const faces = await fa.detectAllFaces(input, opts).withFaceLandmarks().withFaceDescriptors();
      if (faces.length) { lastGoodSize = inputSize; return faces; }
    }
    return [];
  }

  function dist(a, b) {
    let s = 0;
    for (let i = 0; i < 128; i++) { const d = a[i] - b[i]; s += d * d; }
    return Math.sqrt(s);
  }

  // Best and second-best person for a descriptor.
  function match(descriptor, people) {
    let best = null, second = null;
    for (const p of people) {
      let d = Infinity;
      for (const ref of p.descriptors) d = Math.min(d, dist(descriptor, ref));
      if (!best || d < best.distance) { second = best; best = { person: p, distance: d }; }
      else if (!second || d < second.distance) second = { person: p, distance: d };
    }
    return { best, second, margin: best && second ? second.distance - best.distance : 1 };
  }

  // Eye openness from the 68 landmarks (lower = more closed).
  function eyeOpenness(landmarks) {
    const pts = landmarks.positions;
    const ear = (i) => {
      const p = (k) => pts[i + k];
      const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      return (d(p(1), p(5)) + d(p(2), p(4))) / (2 * d(p(0), p(3)));
    };
    return (ear(36) + ear(42)) / 2;
  }

  // Head turn: nose position between the eyes (-1 left … +1 right).
  function headYaw(landmarks) {
    const pts = landmarks.positions;
    const left = pts[36], right = pts[45], nose = pts[30];
    const mid = (left.x + right.x) / 2;
    const w = Math.abs(right.x - left.x) || 1;
    return (nose.x - mid) / (w / 2);
  }

  // Liveness: a blink (eyes clearly close then open) or a head turn.
  function livenessTracker() {
    let openMax = 0, closedSeen = false, yawMin = Infinity, yawMax = -Infinity;
    return {
      update(landmarks) {
        const e = eyeOpenness(landmarks);
        openMax = Math.max(openMax * 0.995, e);
        if (openMax > 0 && e < openMax * 0.7) closedSeen = true;
        const blink = closedSeen && e > openMax * 0.85;
        const y = headYaw(landmarks);
        yawMin = Math.min(yawMin, y); yawMax = Math.max(yawMax, y);
        const turned = yawMax - yawMin > 0.35;
        return { blink, turned, passed: blink || turned };
      },
    };
  }

  // Small JPEG of the video frame for the punch record.
  function snapshot(video, width = 240) {
    const c = document.createElement('canvas');
    const h = Math.round(width * (video.videoHeight / video.videoWidth || 0.75));
    c.width = width; c.height = h;
    c.getContext('2d').drawImage(video, 0, 0, width, h);
    return c.toDataURL('image/jpeg', 0.7);
  }

  async function startCamera(video, facing = 'user') {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = stream;
    video.muted = true;
    video.setAttribute('playsinline', '');
    await video.play();
    return stream;
  }
  function stopCamera(stream) { if (stream) stream.getTracks().forEach(t => t.stop()); }

  function cameraHelp(err) {
    const insecure = location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    if (insecure) return 'The camera only works on the https:// tunnel address or on this computer (localhost).';
    if (err && err.name === 'NotAllowedError') return 'Camera access was blocked. Allow the camera for this site in the browser settings.';
    if (err && err.name === 'NotFoundError') return 'No camera found on this device.';
    return `Camera problem: ${err ? err.message : 'unknown'}`;
  }

  window.uBMSFace = { load, prepare, warmUp, detectAll, match, dist, eyeOpenness, headYaw, livenessTracker, snapshot, startCamera, stopCamera, cameraHelp };
})();
