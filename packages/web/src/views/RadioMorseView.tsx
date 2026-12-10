import { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, Radio, Upload } from 'lucide-react';
import { api, type ChirpLintResult } from '../api';
import { decodeMorseSequence, encodeToMorseString, encodeToPulses } from '../morse';

export function RadioMorseView() {
  const [subTab, setSubTab] = useState<'chirp' | 'morse'>('chirp');

  // CHIRP Linter State
  const [csvText, setCsvText] = useState('');
  const [lintResult, setLintResult] = useState<ChirpLintResult | null>(null);

  // Morse TX State
  const [txMessage, setTxMessage] = useState('SOS NEED WATER');
  const [wpm, setWpm] = useState(7);
  const [audioBeep, setAudioBeep] = useState(true);
  const [isFlashing, setIsFlashing] = useState(false);
  const [flashLit, setFlashLit] = useState(false);
  const flashAbortRef = useRef(false);

  // Morse RX (Webcam) State
  const [rxActive, setRxActive] = useState(false);
  const [brightness, setBrightness] = useState(0);
  const [threshold, setThreshold] = useState(195);
  const [rxRawMorse, setRxRawMorse] = useState('');
  const [rxError, setRxError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  async function runLint(text: string) {
    if (!text.trim()) return;
    const res = await api.lintChirp(text);
    setLintResult(res);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setCsvText(content);
      runLint(content);
    };
    reader.readAsText(file);
  }

  // Optical Morse TX
  async function startMorseFlash() {
    const pulses = encodeToPulses(txMessage);
    if (pulses.length === 0) return;

    flashAbortRef.current = false;
    setIsFlashing(true);
    const unitMs = Math.round(1200 / wpm);
    const audioCtx = audioBeep ? new AudioContext() : null;

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    try {
      for (const p of pulses) {
        if (flashAbortRef.current) break;
        setFlashLit(p.lit);
        let osc: OscillatorNode | null = null;
        if (p.lit && audioCtx) {
          osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.frequency.value = 700;
          gain.gain.value = 0.15;
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
        }
        await sleep(p.units * unitMs);
        if (osc) osc.stop();
      }
    } finally {
      setFlashLit(false);
      setIsFlashing(false);
      if (audioCtx) audioCtx.close();
    }
  }

  function stopMorseFlash() {
    flashAbortRef.current = true;
    setIsFlashing(false);
    setFlashLit(false);
  }

  // Optical Morse RX (Webcam luminance tracker)
  async function toggleCameraRx() {
    if (rxActive) {
      stopCameraRx();
      return;
    }
    setRxError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setRxActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const unitMs = Math.round(1200 / wpm);
      let prevLit = false;
      let stateStart = performance.now();

      const loop = () => {
        if (!videoRef.current || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.drawImage(videoRef.current, 0, 0, 120, 90);
        // Sample central 20x20 reticle
        const frame = ctx.getImageData(50, 35, 20, 20).data;
        let sum = 0;
        for (let i = 0; i < frame.length; i += 4) {
          sum += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2];
        }
        const avg = Math.round(sum / (frame.length / 4));
        setBrightness(avg);

        const isLit = avg >= threshold;
        const now = performance.now();
        const elapsed = now - stateStart;

        if (isLit !== prevLit && elapsed >= unitMs * 0.45) {
          if (prevLit) {
            // Light just turned OFF -> emit dot or dash
            const symbol = elapsed >= unitMs * 2.1 ? '-' : '.';
            setRxRawMorse((prev) => prev + symbol);
          } else {
            // Light just turned ON -> emit char/word gap if dark long enough
            if (elapsed >= unitMs * 5.2) {
              setRxRawMorse((prev) => (prev && !prev.endsWith(' / ') ? prev + ' / ' : prev));
            } else if (elapsed >= unitMs * 2.2) {
              setRxRawMorse((prev) => (prev && !prev.endsWith(' ') ? prev + ' ' : prev));
            }
          }
          prevLit = isLit;
          stateStart = now;
        }

        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'Unable to access webcam.');
      setRxActive(false);
    }
  }

  function stopCameraRx() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRxActive(false);
  }

  useEffect(() => () => stopCameraRx(), []);

  return (
    <div className="stack">
      {isFlashing && (
        <div className={`morse-flash-overlay ${flashLit ? 'lit' : ''}`}>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{txMessage.toUpperCase()}</div>
          <div className="tabular" style={{ fontSize: '1.1rem' }}>
            {encodeToMorseString(txMessage)}
          </div>
          <button className="btn-danger" onClick={stopMorseFlash}>
            Stop flashing
          </button>
        </div>
      )}

      <div className="page-header">
        <div>
          <h1>Radio, BF-F8HP & Optical Morse</h1>
          <p className="page-subtitle">
            Validate your Baofeng BF-F8HP 128-channel CHIRP CSV, plan Meshtastic nodes, or send/decode optical Morse signals offline.
          </p>
        </div>

        <div className="segmented">
          <button className={subTab === 'chirp' ? 'active' : ''} onClick={() => setSubTab('chirp')}>
            BF-F8HP CHIRP validator
          </button>
          <button className={subTab === 'morse' ? 'active' : ''} onClick={() => setSubTab('morse')}>
            Optical Morse transceiver
          </button>
        </div>
      </div>

      {subTab === 'chirp' && (
        <div className="stack">
          <div className="panel stack">
            <div className="row-between">
              <div>
                <h2>CHIRP CSV validator (128-channel BF-F8HP)</h2>
                <p className="muted" style={{ margin: 0 }}>
                  Load your local CHIRP CSV (e.g., GMRS-MURS-NOAA.csv) to catch muted NOAA TSQL tones, TX-enabled weather channels, duplicates, and WA Line A GMRS restrictions. Runs 100% locally.
                </p>
              </div>
              <label className="btn-primary" style={{ cursor: 'pointer' }}>
                <Upload size={16} /> Load CHIRP CSV
                <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleFileUpload} />
              </label>
            </div>

            <textarea
              className="textarea tabular"
              rows={5}
              placeholder="Or paste CHIRP CSV rows here..."
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <div>
              <button className="btn-subtle" onClick={() => runLint(csvText)}>
                <Radio size={15} /> Analyze CSV
              </button>
            </div>
          </div>

          {lintResult && (
            <div className="stack">
              <div className="grid-3">
                <div className="panel">
                  <div className="muted">Programmed channels</div>
                  <div className="metric-value tabular" style={{ marginTop: '0.3rem' }}>
                    {lintResult.totalChannels} / {lintResult.maxChannels}
                  </div>
                </div>
                <div className="panel">
                  <div className="muted">Free BF-F8HP slots</div>
                  <div className="metric-value tabular" style={{ marginTop: '0.3rem' }}>
                    {lintResult.freeSlots}
                  </div>
                </div>
                <div className="panel">
                  <div className="muted">Validator findings</div>
                  <div className="metric-value tabular" style={{ marginTop: '0.3rem' }}>
                    {lintResult.issues.length}
                  </div>
                </div>
              </div>

              {lintResult.issues.length > 0 && (
                <div className="panel">
                  <h2>Recommended fixes before flashing</h2>
                  <div className="list-divider">
                    {lintResult.issues.map((issue, idx) => (
                      <div key={idx} className="row-between">
                        <div>
                          <strong
                            className={
                              issue.severity === 'error'
                                ? 'status-text-danger'
                                : issue.severity === 'warning'
                                  ? 'status-text-warn'
                                  : ''
                            }
                          >
                            Slot {issue.location} ({issue.channelName})
                          </strong>
                          <div className="muted">{issue.message}</div>
                        </div>
                        <span className="muted">{issue.severity}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="panel">
            <h2>Meshtastic LoRa readiness (915 MHz US)</h2>
            <p className="muted" style={{ maxWidth: '72ch', marginBottom: 0 }}>
              When you add Meshtastic nodes (such as Heltec V3, RAK WisBlock, or LilyGO T-Echo), connect via USB Serial on your Surface Laptop Studio. Phase 4 will attach live encrypted mesh chat, GPS node overlays, and SOS beacons directly into this Comms Hub.
            </p>
          </div>
        </div>
      )}

      {subTab === 'morse' && (
        <div className="grid-2">
          {/* TX Panel */}
          <div className="panel stack">
            <div className="row">
              <Flashlight size={20} style={{ color: 'var(--accent)' }} />
              <h2 style={{ margin: 0 }}>Send optical Morse (TX)</h2>
            </div>

            <div>
              <label className="field-label">Message to transmit</label>
              <input
                className="input"
                value={txMessage}
                onChange={(e) => setTxMessage(e.target.value)}
                placeholder="Type SOS or custom message..."
              />
            </div>

            <div className="muted tabular" style={{ background: 'var(--bg-canvas)', padding: '0.65rem', borderRadius: 6 }}>
              {encodeToMorseString(txMessage) || 'Enter letters or numbers above'}
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">Speed ({wpm} WPM)</label>
                <input
                  type="range"
                  min={4}
                  max={14}
                  value={wpm}
                  onChange={(e) => setWpm(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
              <label className="task-item" style={{ alignItems: 'center', marginTop: '1.25rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  className="task-check"
                  checked={audioBeep}
                  onChange={(e) => setAudioBeep(e.target.checked)}
                />
                <span>Play 700 Hz audio tone</span>
              </label>
            </div>

            <div className="row">
              <button className="btn-primary" onClick={startMorseFlash}>
                <Flashlight size={16} /> Flash message full-screen
              </button>
              <button className="btn-subtle" onClick={() => setTxMessage('SOS')}>
                Quick SOS
              </button>
            </div>
          </div>

          {/* RX Panel */}
          <div className="panel stack">
            <div className="row-between">
              <div className="row">
                <Camera size={20} style={{ color: 'var(--accent)' }} />
                <h2 style={{ margin: 0 }}>Decode optical Morse (Camera RX)</h2>
              </div>
              <button className={rxActive ? 'btn-danger' : 'btn-primary'} onClick={toggleCameraRx}>
                {rxActive ? 'Stop camera' : 'Start webcam decoder'}
              </button>
            </div>

            {rxError && <div className="status-text-danger">{rxError}</div>}

            <div style={{ position: 'relative', background: 'var(--bg-canvas)', borderRadius: 8, overflow: 'hidden', minHeight: 190 }}>
              <video ref={videoRef} muted playsInline style={{ width: '100%', display: rxActive ? 'block' : 'none' }} />
              <canvas ref={canvasRef} width={120} height={90} style={{ display: 'none' }} />
              {rxActive ? (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: 44,
                    height: 44,
                    marginLeft: -22,
                    marginTop: -22,
                    border: '2px solid var(--accent)',
                    borderRadius: 6,
                    pointerEvents: 'none',
                  }}
                />
              ) : (
                <div className="muted" style={{ padding: '2.5rem 1.25rem', textAlign: 'center' }}>
                  Point your webcam at a blinking flashlight or screen, center it inside the reticle, and adjust brightness threshold.
                </div>
              )}
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label tabular">Threshold ({threshold}) · Live brightness: {brightness}</label>
                <input
                  type="range"
                  min={80}
                  max={250}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                <button className="btn-subtle" onClick={() => setRxRawMorse('')}>
                  Clear buffer
                </button>
              </div>
            </div>

            <div style={{ background: 'var(--bg-canvas)', padding: '0.75rem', borderRadius: 6 }}>
              <div className="muted tabular">Raw pulses: {rxRawMorse || '—'}</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 600, marginTop: '0.25rem' }}>
                Decoded: {rxRawMorse ? decodeMorseSequence(rxRawMorse) : 'Waiting for signal...'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
