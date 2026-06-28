/* ═══════════════════════════════════════════════
   AURA v2 — APPLICATION LOGIC
   ═══════════════════════════════════════════════ */

// ─── PRODUCTION CONFIGURATION ───
// REPLACE THIS with your actual Hugging Face Space host name once deployed.
// Example: 'yourusername-aura-backend.hf.space'
const PROD_BACKEND_HOST = 'sandeep4646-aura-backend.hf.space';

// ─── GLOBAL STATE ───
let ws;
let isConnected = false;
let isProcessing = false;
let sessionStartTime = null;
let lastEmotion = null;
let emotionChanges = 0;
const HISTORY_MAX = 60;

const state = {
    history: [],
    settings: {
        showBoxes: true,
        ambient: true,
        sound: false,
        confidenceThreshold: 30
    },
    onboarded: false,
    reducedMotion: false
};

// Emotion color mapping
const emotionColors = {
    happy:    '#00f0ff',
    sad:      '#5e8adb',
    angry:    '#ff3366',
    fear:     '#8a2be2',
    surprise: '#f0c040',
    disgust:  '#3cb371',
    neutral:  '#9ba1b0'
};

const emotionLabels = ['happy', 'sad', 'angry', 'surprise', 'fear', 'disgust', 'neutral'];

// ─── DOM REFERENCES ───
const video = document.getElementById('webcam');
const overlay = document.getElementById('overlay');
const ctx = overlay.getContext('2d');
const offscreenCanvas = document.createElement('canvas');
const offscreenCtx = offscreenCanvas.getContext('2d');

const elConnectionDot = document.getElementById('connection-dot');
const elConnectionStatus = document.getElementById('connection-status');
const elEmptyState = document.getElementById('empty-state');
const elAmbientBg = document.getElementById('ambient-bg');
const elLabelsLayer = document.getElementById('emotion-labels-layer');

const statDominant = document.getElementById('stat-dominant');
const statDuration = document.getElementById('stat-duration');
const statChanges = document.getElementById('stat-changes');

const btnSnapshot = document.getElementById('btn-snapshot');
const btnExport = document.getElementById('btn-export');

// ─── PERFORMANCE DETECTION ───
function detectPerformanceLevel() {
    const cores = navigator.hardwareConcurrency || 2;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.reducedMotion = reducedMotion;
    // low = fewer than 4 cores or reduced motion preference
    return (cores < 4 || reducedMotion) ? 'low' : 'high';
}

const performanceLevel = detectPerformanceLevel();

// ═══════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    initOnboarding();
    initGSAP();
    initCharts();
    initPreviewCharts();
    initSettingsDrawer();
    initMobileNav();
    initScrollSpy();
    initCounterAnimations();

    // Session timer
    setInterval(updateSessionDuration, 1000);

    // Action buttons
    btnSnapshot.addEventListener('click', captureSnapshot);
    btnExport.addEventListener('click', exportLog);

    // Retry camera button
    document.getElementById('btn-retry-camera').addEventListener('click', () => {
        cameraRetryCount = 0;
        initCamera();
    });
});

// ═══════════════════════════════════════════════
// ONBOARDING
// ═══════════════════════════════════════════════
function initOnboarding() {
    const overlayEl = document.getElementById('onboarding-overlay');
    const nextBtn = document.getElementById('onboarding-next');
    const skipBtn = document.getElementById('onboarding-skip');
    const dots = overlayEl.querySelectorAll('.onboarding-dots .dot');
    const steps = overlayEl.querySelectorAll('.onboarding-step');

    // Check if already onboarded
    if (localStorage.getItem('aura-onboarded') === 'true') {
        overlayEl.classList.add('hidden');
        startApp();
        return;
    }

    let currentStep = 1;

    function goToStep(step) {
        steps.forEach(s => s.classList.remove('active'));
        dots.forEach(d => {
            d.classList.remove('active');
            d.setAttribute('aria-selected', 'false');
        });
        const targetStep = overlayEl.querySelector(`.onboarding-step[data-step="${step}"]`);
        const targetDot = overlayEl.querySelector(`.dot[data-goto="${step}"]`);
        if (targetStep) targetStep.classList.add('active');
        if (targetDot) {
            targetDot.classList.add('active');
            targetDot.setAttribute('aria-selected', 'true');
        }
        currentStep = step;

        // Update button text on last step
        const nextSpan = nextBtn.querySelector('span');
        if (step === 3) {
            nextSpan.textContent = 'Launch';
            nextBtn.querySelector('i').className = 'fa-solid fa-rocket';
        } else {
            nextSpan.textContent = 'Next';
            nextBtn.querySelector('i').className = 'fa-solid fa-arrow-right';
        }
    }

    nextBtn.addEventListener('click', () => {
        if (currentStep < 3) {
            goToStep(currentStep + 1);
        } else {
            completeOnboarding();
        }
    });

    skipBtn.addEventListener('click', completeOnboarding);

    dots.forEach(dot => {
        dot.addEventListener('click', () => {
            const target = parseInt(dot.dataset.goto);
            if (target) goToStep(target);
        });
    });

    // Keyboard: Escape to skip
    overlayEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') completeOnboarding();
    });

    function completeOnboarding() {
        localStorage.setItem('aura-onboarded', 'true');
        overlayEl.classList.add('hidden');
        startApp();
    }
}

function startApp() {
    initCamera();
}

// ═══════════════════════════════════════════════
// GSAP ANIMATIONS
// ═══════════════════════════════════════════════
function initGSAP() {
    if (state.reducedMotion) return;

    gsap.registerPlugin(ScrollTrigger);

    // Hero stagger
    gsap.to('.stagger-text .word', {
        y: 0,
        opacity: 1,
        duration: 0.8,
        stagger: 0.12,
        ease: 'power3.out',
        delay: 0.3
    });

    gsap.to('.tagline', {
        y: 0,
        opacity: 1,
        duration: 0.8,
        ease: 'power3.out',
        delay: 0.9
    });

    gsap.to('.cta-button', {
        y: 0,
        opacity: 1,
        duration: 0.8,
        ease: 'power3.out',
        delay: 1.1
    });

    // Scroll-triggered reveals
    gsap.utils.toArray('.gs-reveal').forEach(elem => {
        gsap.from(elem, {
            scrollTrigger: {
                trigger: elem,
                start: 'top 88%',
                toggleActions: 'play none none none'
            },
            y: 40,
            opacity: 0,
            duration: 0.7,
            ease: 'power2.out'
        });
    });

    // Pipeline flow items
    gsap.utils.toArray('.gs-flow').forEach((elem, i) => {
        gsap.from(elem, {
            scrollTrigger: {
                trigger: '#how-it-works',
                start: 'top 75%',
                toggleActions: 'play none none none'
            },
            scale: 0.85,
            opacity: 0,
            duration: 0.5,
            delay: i * 0.1,
            ease: 'back.out(1.4)'
        });
    });
}

// ═══════════════════════════════════════════════
// CHARTS
// ═══════════════════════════════════════════════
let confidenceChart, timelineChart;

function initCharts() {
    Chart.defaults.color = '#9ba1b0';
    Chart.defaults.font.family = "'Inter', sans-serif";

    // 1. Confidence Radar
    const ctxConf = document.getElementById('confidenceChart').getContext('2d');
    confidenceChart = new Chart(ctxConf, {
        type: 'radar',
        data: {
            labels: ['Happy', 'Sad', 'Angry', 'Surprise', 'Fear', 'Disgust', 'Neutral'],
            datasets: [{
                label: 'Confidence %',
                data: [0, 0, 0, 0, 0, 0, 0],
                backgroundColor: 'rgba(0, 240, 255, 0.12)',
                borderColor: '#00f0ff',
                pointBackgroundColor: '#00f0ff',
                pointBorderColor: 'rgba(0, 0, 0, 0.4)',
                pointRadius: 3,
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: performanceLevel === 'low' ? 0 : 300 },
            scales: {
                r: {
                    angleLines: { color: 'rgba(255, 255, 255, 0.06)' },
                    grid: { color: 'rgba(255, 255, 255, 0.06)' },
                    pointLabels: { font: { size: 10 } },
                    ticks: { display: false },
                    suggestedMin: 0,
                    suggestedMax: 100
                }
            },
            plugins: { legend: { display: false } }
        }
    });

    // 2. Timeline — ALL 7 emotions
    const ctxTime = document.getElementById('timelineChart').getContext('2d');
    const timelineDatasets = emotionLabels.map(emotion => ({
        label: emotion.charAt(0).toUpperCase() + emotion.slice(1),
        data: [],
        borderColor: emotionColors[emotion],
        backgroundColor: emotionColors[emotion] + '0D',
        borderWidth: 1.5,
        fill: false,
        tension: 0.35,
        pointRadius: 0
    }));

    timelineChart = new Chart(ctxTime, {
        type: 'line',
        data: {
            labels: [],
            datasets: timelineDatasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: {
                    min: 0,
                    max: 100,
                    display: false
                },
                x: {
                    grid: { display: false },
                    ticks: { maxTicksLimit: 8, font: { size: 10 } }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        boxWidth: 8,
                        usePointStyle: true,
                        font: { size: 10 },
                        padding: 12
                    }
                }
            }
        }
    });
}

// ═══════════════════════════════════════════════
// ANALYTICS PREVIEW (Static Demo Charts)
// ═══════════════════════════════════════════════
function initPreviewCharts() {
    // Sample bar chart
    const ctxBar = document.getElementById('previewBarChart');
    if (!ctxBar) return;
    new Chart(ctxBar.getContext('2d'), {
        type: 'bar',
        data: {
            labels: ['Happy', 'Sad', 'Angry', 'Surprise', 'Fear', 'Disgust', 'Neutral'],
            datasets: [{
                data: [35, 8, 12, 18, 5, 3, 19],
                backgroundColor: emotionLabels.map(e => emotionColors[e] + '80'),
                borderColor: emotionLabels.map(e => emotionColors[e]),
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    grid: { color: 'rgba(255,255,255,0.04)' },
                    ticks: { font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { font: { size: 10 } }
                }
            }
        }
    });

    // Sample line chart
    const ctxLine = document.getElementById('previewLineChart');
    if (!ctxLine) return;
    const sampleLabels = Array.from({ length: 20 }, (_, i) => `${i * 3}s`);
    new Chart(ctxLine.getContext('2d'), {
        type: 'line',
        data: {
            labels: sampleLabels,
            datasets: [{
                label: 'Confidence',
                data: [82, 88, 91, 87, 93, 90, 95, 89, 92, 96, 88, 94, 91, 87, 93, 95, 90, 88, 92, 94],
                borderColor: '#00f0ff',
                backgroundColor: 'rgba(0, 240, 255, 0.08)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    min: 70,
                    max: 100,
                    grid: { color: 'rgba(255,255,255,0.04)' },
                    ticks: { font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { maxTicksLimit: 6, font: { size: 10 } }
                }
            }
        }
    });
}

// ═══════════════════════════════════════════════
// COUNTER ANIMATIONS (Analytics Preview)
// ═══════════════════════════════════════════════
function initCounterAnimations() {
    const counters = document.querySelectorAll('.analytics-stat-number');
    if (!counters.length) return;

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const el = entry.target;
                const target = parseInt(el.dataset.target);
                if (isNaN(target)) return;
                animateCounter(el, target);
                observer.unobserve(el);
            }
        });
    }, { threshold: 0.5 });

    counters.forEach(c => observer.observe(c));
}

function animateCounter(el, target) {
    const duration = state.reducedMotion ? 0 : 1200;
    const start = performance.now();

    function tick(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
        el.textContent = Math.round(eased * target);
        if (progress < 1) requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
}

// ═══════════════════════════════════════════════
// WEBCAM & WEBSOCKET
// ═══════════════════════════════════════════════
let cameraRetryCount = 0;
const MAX_AUTO_RETRIES = 3;

async function initCamera() {
    const blockedState = document.getElementById('camera-blocked-state');
    const errorTitle = document.getElementById('camera-error-title');
    const errorDetail = document.getElementById('camera-error-detail');

    // Release any existing stream first
    if (video.srcObject) {
        video.srcObject.getTracks().forEach(t => t.stop());
        video.srcObject = null;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
        });
        video.srcObject = stream;

        // Hide error state on success
        blockedState.classList.remove('active');
        cameraRetryCount = 0;

        video.onloadedmetadata = () => {
            overlay.width = video.videoWidth;
            overlay.height = video.videoHeight;
            offscreenCanvas.width = video.videoWidth;
            offscreenCanvas.height = video.videoHeight;
            enumerateCameras();
            connectWebSocket();
        };
    } catch (err) {
        console.error('Camera error:', err);

        // Show appropriate error based on type
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            errorTitle.textContent = 'Camera Permission Denied';
            errorDetail.textContent = 'Please allow camera access in your browser settings and click Retry.';
            showToast('Camera permission denied — check browser settings', 'error');
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
            errorTitle.textContent = 'Camera In Use';
            errorDetail.textContent = 'Your camera is being used by another app. Close it and click Retry.';
            showToast('Camera is in use by another application', 'error');

            // Auto-retry for device-in-use errors (often transient)
            if (cameraRetryCount < MAX_AUTO_RETRIES) {
                cameraRetryCount++;
                const delay = cameraRetryCount * 2000;
                errorDetail.textContent = `Retrying automatically in ${delay / 1000}s... (${cameraRetryCount}/${MAX_AUTO_RETRIES})`;
                setTimeout(initCamera, delay);
                blockedState.classList.add('active');
                elConnectionStatus.textContent = 'Retrying Camera...';
                elConnectionDot.className = 'pulse-dot error';
                return;
            }
        } else if (err.name === 'NotFoundError') {
            errorTitle.textContent = 'No Camera Found';
            errorDetail.textContent = 'No camera device was detected. Please connect a camera and click Retry.';
            showToast('No camera device found', 'error');
        } else {
            errorTitle.textContent = 'Camera Unavailable';
            errorDetail.textContent = 'An unexpected error occurred. Please try again.';
            showToast('Camera error: ' + err.message, 'error');
        }

        blockedState.classList.add('active');
        elConnectionStatus.textContent = 'Camera Blocked';
        elConnectionDot.className = 'pulse-dot error';
    }
}

async function enumerateCameras() {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(d => d.kind === 'videoinput');
        const select = document.getElementById('camera-source');
        // Clear existing options
        select.innerHTML = '';
        videoDevices.forEach((device, i) => {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.textContent = device.label || `Camera ${i + 1}`;
            select.appendChild(option);
        });

        select.addEventListener('change', async () => {
            const deviceId = select.value;
            if (!deviceId) return;
            // Stop current stream
            const tracks = video.srcObject?.getTracks();
            tracks?.forEach(t => t.stop());
            // Start new stream
            try {
                const newStream = await navigator.mediaDevices.getUserMedia({
                    video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
                });
                video.srcObject = newStream;
                showToast('Camera switched', 'success');
            } catch (e) {
                showToast('Failed to switch camera', 'error');
            }
        });
    } catch (e) {
        // Camera enumeration not supported
    }
}

function connectWebSocket() {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const protocol = isLocal ? (window.location.protocol === 'https:' ? 'wss:' : 'ws:') : 'wss:';
    const host = isLocal ? window.location.host : PROD_BACKEND_HOST;

    console.log(`Connecting WebSocket to: ${protocol}//${host}/ws`);
    ws = new WebSocket(`${protocol}//${host}/ws`);

    ws.onopen = () => {
        isConnected = true;
        sessionStartTime = Date.now();
        elConnectionStatus.textContent = 'Neural Engine Live';
        elConnectionDot.className = 'pulse-dot connected';
        showToast('Neural Engine Connected', 'success');
        sendFrameLoop();
    };

    ws.onclose = () => {
        isConnected = false;
        elConnectionStatus.textContent = 'Connection Lost — Reconnecting...';
        elConnectionDot.className = 'pulse-dot error';
        setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = () => {};

    ws.onmessage = (event) => {
        isProcessing = false;
        try {
            const data = JSON.parse(event.data);
            processEngineData(data);
        } catch (e) {
            // Ignore malformed messages
        }
    };
}

function sendFrameLoop() {
    if (!isConnected) return;

    if (!isProcessing && video.readyState === video.HAVE_ENOUGH_DATA) {
        offscreenCtx.drawImage(video, 0, 0, offscreenCanvas.width, offscreenCanvas.height);
        const base64Image = offscreenCanvas.toDataURL('image/jpeg', 0.5);
        isProcessing = true;
        ws.send(JSON.stringify({ image: base64Image }));
    }
    requestAnimationFrame(sendFrameLoop);
}

// ═══════════════════════════════════════════════
// DATA PROCESSING & RENDERING
// ═══════════════════════════════════════════════
const activeFaceLabels = new Map(); // Track DOM labels per face

function processEngineData(data) {
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    if (data.faces && data.faces.length > 0) {
        // Filter by confidence threshold
        const threshold = state.settings.confidenceThreshold;
        const filteredFaces = data.faces.filter(face => {
            if (!face.scores) return true;
            const maxScore = Math.max(...Object.values(face.scores));
            return maxScore >= threshold;
        });

        if (filteredFaces.length > 0) {
            elEmptyState.classList.remove('active');

            if (state.settings.showBoxes) {
                filteredFaces.forEach(face => drawCinematicBox(face));
            }

            // Update crossfading emotion labels
            updateEmotionLabels(filteredFaces);

            // Analytics from primary face
            const primaryFace = filteredFaces[0];
            updateAnalytics(primaryFace);

            // Ambient background
            if (state.settings.ambient) {
                const color = emotionColors[primaryFace.emotion] || emotionColors.neutral;
                document.documentElement.style.setProperty('--ambient-color', color);
            }
        } else {
            showEmptyState();
        }
    } else {
        showEmptyState();
    }
}

function showEmptyState() {
    elEmptyState.classList.add('active');
    clearEmotionLabels();
    statDominant.textContent = 'Scanning...';
    statDominant.style.color = '';
    if (state.settings.ambient) {
        document.documentElement.style.setProperty('--ambient-color', emotionColors.neutral);
    }
}

function drawCinematicBox(face) {
    const { x, y, w, h, emotion } = face;
    const color = emotionColors[emotion] || emotionColors.neutral;

    // Scale coordinates to canvas size
    const scaleX = overlay.width / video.videoWidth;
    const scaleY = overlay.height / video.videoHeight;
    const sx = x * scaleX;
    const sy = y * scaleY;
    const sw = w * scaleX;
    const sh = h * scaleY;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;

    const len = Math.min(sw, sh) * 0.2;
    ctx.beginPath();
    // Top-Left
    ctx.moveTo(sx, sy + len); ctx.lineTo(sx, sy); ctx.lineTo(sx + len, sy);
    // Top-Right
    ctx.moveTo(sx + sw - len, sy); ctx.lineTo(sx + sw, sy); ctx.lineTo(sx + sw, sy + len);
    // Bottom-Right
    ctx.moveTo(sx + sw, sy + sh - len); ctx.lineTo(sx + sw, sy + sh); ctx.lineTo(sx + sw - len, sy + sh);
    // Bottom-Left
    ctx.moveTo(sx + len, sy + sh); ctx.lineTo(sx, sy + sh); ctx.lineTo(sx, sy + sh - len);
    ctx.stroke();
    ctx.shadowBlur = 0;
}

// ─── CROSSFADING EMOTION LABELS ───
function updateEmotionLabels(faces) {
    const videoContainer = document.querySelector('.video-container');
    const containerRect = videoContainer.getBoundingClientRect();
    const scaleX = containerRect.width / video.videoWidth;
    const scaleY = containerRect.height / video.videoHeight;

    // Track which face indices are active
    const activeIndices = new Set();

    faces.forEach((face, index) => {
        activeIndices.add(index);
        const { x, y, emotion } = face;
        const color = emotionColors[emotion] || emotionColors.neutral;

        // Position in percentage relative to video
        const leftPct = (x / video.videoWidth) * 100;
        const topPct = ((y - 20) / video.videoHeight) * 100;

        let labelEl = activeFaceLabels.get(index);

        if (!labelEl) {
            // Create new label
            labelEl = document.createElement('span');
            labelEl.className = 'emotion-label';
            elLabelsLayer.appendChild(labelEl);
            activeFaceLabels.set(index, labelEl);
        }

        // Update position
        labelEl.style.left = `${Math.max(0, leftPct)}%`;
        labelEl.style.top = `${Math.max(2, topPct)}%`;

        // Crossfade: only update text if emotion changed
        const currentText = labelEl.dataset.emotion;
        if (currentText !== emotion) {
            labelEl.classList.add('fading-out');
            setTimeout(() => {
                labelEl.textContent = emotion.toUpperCase();
                labelEl.dataset.emotion = emotion;
                labelEl.style.color = color;
                labelEl.classList.remove('fading-out');
            }, 200); // Half of the CSS transition duration
        }
    });

    // Remove labels for faces no longer detected
    activeFaceLabels.forEach((labelEl, index) => {
        if (!activeIndices.has(index)) {
            labelEl.classList.add('fading-out');
            setTimeout(() => {
                labelEl.remove();
                activeFaceLabels.delete(index);
            }, 400);
        }
    });
}

function clearEmotionLabels() {
    activeFaceLabels.forEach(el => el.remove());
    activeFaceLabels.clear();
}

// ═══════════════════════════════════════════════
// ANALYTICS UPDATES
// ═══════════════════════════════════════════════
function updateAnalytics(face) {
    const { emotion, scores } = face;

    // Volatility
    if (lastEmotion && lastEmotion !== emotion) {
        emotionChanges++;
        statChanges.textContent = emotionChanges;
        if (state.settings.sound) playChangeSound();
    }
    lastEmotion = emotion;

    // Dominant display
    statDominant.textContent = emotion.toUpperCase();
    statDominant.style.color = emotionColors[emotion] || '';

    if (!scores) return;

    // Confidence radar
    confidenceChart.data.datasets[0].data = emotionLabels.map(e => scores[e] || 0);
    confidenceChart.update();

    // History
    const now = new Date();
    const timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    state.history.push({ time: timeStr, dominant: emotion, scores: { ...scores } });
    if (state.history.length > HISTORY_MAX) state.history.shift();

    updateTimelineChart();
}

function updateTimelineChart() {
    timelineChart.data.labels = state.history.map(h => h.time);
    emotionLabels.forEach((emotion, i) => {
        timelineChart.data.datasets[i].data = state.history.map(h => h.scores[emotion] || 0);
    });
    timelineChart.update();
}

function updateSessionDuration() {
    if (!sessionStartTime || !isConnected) return;
    const diff = Math.floor((Date.now() - sessionStartTime) / 1000);
    const m = String(Math.floor(diff / 60)).padStart(2, '0');
    const s = String(diff % 60).padStart(2, '0');
    statDuration.textContent = `${m}:${s}`;
}

// ═══════════════════════════════════════════════
// EXPORT & SNAPSHOT
// ═══════════════════════════════════════════════
function captureSnapshot() {
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = video.videoWidth;
    snapCanvas.height = video.videoHeight;
    const snapCtx = snapCanvas.getContext('2d');
    snapCtx.drawImage(video, 0, 0);
    snapCtx.drawImage(overlay, 0, 0);

    const link = document.createElement('a');
    link.download = `aura-snapshot-${Date.now()}.png`;
    link.href = snapCanvas.toDataURL('image/png');
    link.click();
    showToast('Snapshot saved', 'success');
}

function exportLog() {
    if (state.history.length === 0) {
        showToast('No data to export yet', 'error');
        return;
    }

    const dataStr = JSON.stringify(state.history, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `aura-session-${Date.now()}.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Session exported as JSON', 'success');
}

// ═══════════════════════════════════════════════
// SETTINGS DRAWER
// ═══════════════════════════════════════════════
function initSettingsDrawer() {
    const drawer = document.getElementById('settings-drawer');
    const backdrop = document.getElementById('drawer-backdrop');
    const btnOpen = document.getElementById('open-settings');
    const btnClose = document.getElementById('close-settings');

    function openDrawer() {
        drawer.classList.add('open');
        backdrop.classList.add('visible');
        // Trap focus
        btnClose.focus();
    }

    function closeDrawer() {
        drawer.classList.remove('open');
        backdrop.classList.remove('visible');
        btnOpen.focus();
    }

    btnOpen.addEventListener('click', openDrawer);
    btnClose.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);

    // Escape to close
    drawer.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeDrawer();
    });

    // Toggle bindings
    document.getElementById('toggle-boxes').addEventListener('change', (e) => {
        state.settings.showBoxes = e.target.checked;
        if (!e.target.checked) clearEmotionLabels();
    });
    document.getElementById('toggle-ambient').addEventListener('change', (e) => {
        state.settings.ambient = e.target.checked;
        if (!e.target.checked) {
            document.documentElement.style.setProperty('--ambient-color', emotionColors.neutral);
        }
    });
    document.getElementById('toggle-sound').addEventListener('change', (e) => {
        state.settings.sound = e.target.checked;
    });

    // Confidence threshold
    const thresholdSlider = document.getElementById('confidence-threshold');
    const thresholdValue = document.getElementById('threshold-value');
    thresholdSlider.addEventListener('input', (e) => {
        state.settings.confidenceThreshold = parseInt(e.target.value);
        thresholdValue.textContent = `${e.target.value}%`;
    });
}

// ═══════════════════════════════════════════════
// MOBILE NAVIGATION
// ═══════════════════════════════════════════════
function initMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const overlay = document.getElementById('mobile-nav-overlay');
    const links = overlay.querySelectorAll('.mobile-nav-link');

    function openNav() {
        toggle.classList.add('open');
        toggle.setAttribute('aria-expanded', 'true');
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }

    function closeNav() {
        toggle.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    toggle.addEventListener('click', () => {
        if (overlay.classList.contains('open')) {
            closeNav();
        } else {
            openNav();
        }
    });

    links.forEach(link => {
        link.addEventListener('click', closeNav);
    });

    // Escape to close
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.classList.contains('open')) {
            closeNav();
            toggle.focus();
        }
    });
}

// ═══════════════════════════════════════════════
// SCROLL SPY
// ═══════════════════════════════════════════════
function initScrollSpy() {
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.nav-links a[data-section]');

    if (!sections.length || !navLinks.length) return;

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = entry.target.id;
                navLinks.forEach(link => {
                    link.classList.toggle('active', link.dataset.section === id);
                });
            }
        });
    }, {
        rootMargin: '-30% 0px -60% 0px',
        threshold: 0
    });

    sections.forEach(section => observer.observe(section));
}

// ═══════════════════════════════════════════════
// TOAST SYSTEM
// ═══════════════════════════════════════════════
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const iconMap = {
        success: 'fa-check-circle',
        error: 'fa-exclamation-circle',
        info: 'fa-info-circle'
    };

    toast.innerHTML = `<i class="fa-solid ${iconMap[type] || iconMap.info}" aria-hidden="true"></i> ${message}`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('hiding');
        toast.addEventListener('animationend', () => toast.remove());
    }, 3000);
}

// ═══════════════════════════════════════════════
// AUDIO FEEDBACK
// ═══════════════════════════════════════════════
function playChangeSound() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.1);

        gain.gain.setValueAtTime(0, audioCtx.currentTime);
        gain.gain.linearRampToValueAtTime(0.08, audioCtx.currentTime + 0.04);
        gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.18);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
    } catch (e) {
        // Audio not supported
    }
}
