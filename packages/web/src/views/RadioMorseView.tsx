import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Flashlight, Mic, Radio, Upload, Volume2, Wrench } from 'lucide-react';
import { api, type ChirpLintResult } from '../api';
import { decodeMorseSequence, encodeToMorseString, encodeToPulses } from '../morse';

type TxMode = 'both' | 'sound' | 'light';
type RxMode = 'camera' | 'audio';

export function RadioMorseView() {
  const [subTab, setSubTab] = useState<'chirp' | 'morse'>('morse');

  // CHIRP Linter & Auto-Fix State
  const [csvText, setCsvText] = useState('');
  const [loadedFilename, setLoadedFilename] = useState('BF-F8HP-channels.csv');
  const [lintResult, setLintResult] = useState<ChirpLintResult | null>(null);
  const [lockLineATx, setLockLineATx] = useState(false);
  const [fixedCsv, setFixedCsv] = useState('');
  const [fixChanges, setFixChanges] = useState<string[]>([]);

  // Morse TX State (Light + Sound / Radio CW)
  const [txMessage, setTxMessage] = useState('SOS NEED WATER');
  const [txMode, setTxMode] = useState<TxMode>('both');
  const [wpm, setWpm] = useState(8);
  const [toneHz, setToneHz] = useState(700);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [flashLit, setFlashLit] = useState(false);
  const [txProgress, setTxProgress] = useState(0);
  const txAbortRef = useRef(false);

  // Morse RX State (Camera Light OR Mic Sound / Radio CW)
  const [rxMode, setRxMode] = useState<RxMode>('audio');
  const [rxActive, setRxActive] = useState(false);
  const [signalLevel, setSignalLevel] = useState(0);
  const [detectedHz, setDetectedHz] = useState(0);
  const [camThreshold, setCamThreshold] = useState(195);
  const [audioThreshold, setAudioThreshold] = useState(135);
  const [rxRawMorse, setRxRawMorse] = useState('');
  const [rxError, setRxError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  async function runLint(text: string) {
    if (!text.trim()) return;
    setFixedCsv('');
    setFixChanges([]);
    const res = await api.lintChirp(text);
    setLintResult(res);
  }

  async function runAutoFix() {
    if (!csvText.trim()) return;
    const res = await api.fixChirp(csvText, {
      fixNoaaTsql: true,
      lockNoaaTx: true,
      deduplicate: true,
      lockLineATx,
      renumberLocations: true,
    });
    setFixedCsv(res.fixedCsv);
    setFixChanges(res.changes);
    setCsvText(res.fixedCsv);
    setLintResult(res.lint);
  }

  function downloadFixedCsv() {
    const content = fixedCsv || csvText;
    if (!content.trim()) return;
    const baseName = loadedFilename.replace(/\.csv$/i, '');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}-fixed.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadedFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setCsvText(content);
      runLint(content);
    };
    reader.readAsText(file);
  }

  // Dual-Mode Morse TX (Optical Screen Flash + Radio/CW Audio Tone)
  async function startMorseTx() {
    const pulses = encodeToPulses(txMessage);
    if (pulses.length === 0) return;

    txAbortRef.current = false;
    setIsTransmitting(true);
    setTxProgress(0);

    const unitMs = Math.round(1200 / wpm);
    const useSound = txMode === 'both' || txMode === 'sound';
    const useLight = txMode === 'both' || txMode === 'light';
    const audioCtx = useSound ? new AudioContext() : null;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    try {
      for (let i = 0; i < pulses.length; i++) {
        if (txAbortRef.current) break;
        const p = pulses[i];
        setTxProgress(Math.round(((i + 1) / pulses.length) * 100));
        if (useLight) setFlashLit(p.lit);

        let osc: OscillatorNode | null = null;
        if (p.lit && audioCtx) {
          osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.value = toneHz;
          // Gentle 5ms attack/release to avoid speaker/radio clicks
          const now = audioCtx.currentTime;
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.22, now + 0.006);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
        }

        await sleep(p.units * unitMs);

        if (osc && audioCtx) {
          osc.stop();
          osc.disconnect();
        }
      }
    } finally {
      setFlashLit(false);
      setIsTransmitting(false);
      setTxProgress(0);
      if (audioCtx) audioCtx.close();
    }
  }

  function stopMorseTx() {
    txAbortRef.current = true;
    setIsTransmitting(false);
    setFlashLit(false);
    setTxProgress(0);
  }

  // Unified Morse RX Cleanup
  function stopRx() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setRxActive(false);
    setSignalLevel(0);
    setDetectedHz(0);
  }

  // Dual-Mode Morse RX (Camera Luminance OR Microphone CW Audio FFT)
  async function toggleRx() {
    if (rxActive) {
      stopRx();
      return;
    }
    setRxError('');
    const unitMs = Math.round(1200 / wpm);
    let prevActive = false;
    let stateStart = performance.now();

    const processState = (isHigh: boolean) => {
      const now = performance.now();
      const elapsed = now - stateStart;

      if (isHigh !== prevActive && elapsed >= unitMs * 0.42) {
        if (prevActive) {
          const symbol = elapsed >= unitMs * 2.1 ? '-' : '.';
          setRxRawMorse((prev) => prev + symbol);
        } else {
          if (elapsed >= unitMs * 5.2) {
            setRxRawMorse((prev) => (prev && !prev.endsWith(' / ') ? prev + ' / ' : prev));
          } else if (elapsed >= unitMs * 2.2) {
            setRxRawMorse((prev) => (prev && !prev.endsWith(' ') ? prev + ' ' : prev));
          }
        }
        prevActive = isHigh;
        stateStart = now;
      }
    };

    try {
      if (rxMode === 'camera') {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        streamRef.current = stream;
        setRxActive(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const loop = () => {
          if (!videoRef.current || !canvasRef.current) return;
          const ctx = canvasRef.current.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(videoRef.current, 0, 0, 120, 90);
          const frame = ctx.getImageData(50, 35, 20, 20).data;
          let sum = 0;
          for (let i = 0; i < frame.length; i += 4) {
            sum += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2];
          }
          const avg = Math.round(sum / (frame.length / 4));
          setSignalLevel(avg);
          processState(avg >= camThreshold);
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      } else {
        // Microphone / Radio CW Audio Decoder via Web Audio FFT (400–1200 Hz band)
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        streamRef.current = stream;
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.25;
        source.connect(analyser);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const hzPerBin = ctx.sampleRate / analyser.fftSize;
        const minBin = Math.max(1, Math.floor(400 / hzPerBin));
        const maxBin = Math.min(freqData.length - 1, Math.ceil(1200 / hzPerBin));

        setRxActive(true);

        const loop = () => {
          analyser.getByteFrequencyData(freqData);
          let peakMag = 0;
          let peakBin = minBin;
          for (let b = minBin; b <= maxBin; b++) {
            if (freqData[b] > peakMag) {
              peakMag = freqData[b];
              peakBin = b;
            }
          }
          setSignalLevel(peakMag);
          setDetectedHz(peakMag >= 40 ? Math.round(peakBin * hzPerBin) : 0);
          processState(peakMag >= audioThreshold);
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      }
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'Unable to access camera or microphone.');
      stopRx();
    }
  }

  useEffect(() => () => stopRx(), []);

  function handleSwitchRxMode(next: RxMode) {
    if (rxActive) stopRx();
    setRxMode(next);
  }

  const activeThreshold = rxMode === 'camera' ? camThreshold : audioThreshold;
  const showFullScreenFlash = isTransmitting && (txMode === 'both' || txMode === 'light');

  return (
    <div className="stack">
      {showFullScreenFlash && (
        <div className={`morse-flash-overlay ${flashLit ? 'lit' : ''}`}>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{txMessage.toUpperCase()}</div>
          <div className="tabular" style={{ fontSize: '1.1rem' }}>
            {encodeToMorseString(txMessage)}
          </div>
          <button className="btn-danger" onClick={stopMorseTx}>
            Stop transmitting ({txProgress}%)
          </button>
        </div>
      )}

      <div className="page-header">
        <div>
          <h1>Radio, BF-F8HP & Morse Transceiver</h1>
          <p className="page-subtitle">
            Send and decode Morse over light (screen/camera) or sound (speaker/mic for your BF-F8HP radio), and validate CHIRP CSVs offline.
          </p>
        </div>

        <div className="segmented">
          <button className={subTab === 'morse' ? 'active' : ''} onClick={() => setSubTab('morse')}>
            Light & sound Morse
          </button>
          <button className={subTab === 'chirp' ? 'active' : ''} onClick={() => setSubTab('chirp')}>
            BF-F8HP CHIRP validator
          </button>
        </div>
      </div>

      {subTab === 'morse' && (
        <div className="grid-2">
          {/* TX Panel */}
          <div className="panel stack">
            <div className="row-between">
              <div className="row">
                {txMode === 'sound' ? (
                  <Volume2 size={20} style={{ color: 'var(--accent)' }} />
                ) : (
                  <Flashlight size={20} style={{ color: 'var(--accent)' }} />
                )}
                <h2 style={{ margin: 0 }}>Send Morse (TX)</h2>
              </div>

              <div className="segmented" role="group" aria-label="Transmit output mode">
                <button className={txMode === 'both' ? 'active' : ''} onClick={() => setTxMode('both')}>
                  Light + Sound
                </button>
                <button className={txMode === 'sound' ? 'active' : ''} onClick={() => setTxMode('sound')}>
                  Sound (Radio)
                </button>
                <button className={txMode === 'light' ? 'active' : ''} onClick={() => setTxMode('light')}>
                  Light only
                </button>
              </div>
            </div>

            <div>
              <label className="field-label">Message to transmit</label>
              <input
                className="input"
                value={txMessage}
                onChange={(e) => setTxMessage(e.target.value)}
                placeholder="Type SOS, callsign, or custom message..."
              />
            </div>

            <div className="muted tabular" style={{ background: 'var(--bg-canvas)', padding: '0.65rem', borderRadius: 6 }}>
              {encodeToMorseString(txMessage) || 'Enter letters or numbers above'}
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label tabular">Speed ({wpm} WPM)</label>
                <input
                  type="range"
                  min={5}
                  max={18}
                  value={wpm}
                  onChange={(e) => setWpm(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label tabular">CW tone frequency ({toneHz} Hz)</label>
                <select
                  className="select tabular"
                  value={toneHz}
                  onChange={(e) => setToneHz(Number(e.target.value))}
                  disabled={txMode === 'light'}
                >
                  <option value={600}>600 Hz (Deep CW)</option>
                  <option value={700}>700 Hz (Standard Radio CW)</option>
                  <option value={800}>800 Hz (High-Cut / Noisy Band)</option>
                </select>
              </div>
            </div>

            {isTransmitting && txMode === 'sound' && (
              <div>
                <div className="muted tabular">Transmitting CW audio ({txProgress}%)...</div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${txProgress}%` }} />
                </div>
              </div>
            )}

            <div className="row">
              {isTransmitting ? (
                <button className="btn-danger" onClick={stopMorseTx}>
                  Stop transmitting
                </button>
              ) : (
                <button className="btn-primary" onClick={startMorseTx}>
                  {txMode === 'sound' ? <Volume2 size={16} /> : <Flashlight size={16} />}
                  {txMode === 'sound'
                    ? 'Play CW tone (Radio / Speaker)'
                    : txMode === 'light'
                      ? 'Flash screen silently'
                      : 'Transmit Light + Sound'}
                </button>
              )}
              <button className="btn-subtle" onClick={() => setTxMessage('SOS')}>
                Quick SOS
              </button>
            </div>

            <div className="muted" style={{ fontSize: '0.8125rem' }}>
              Radio tip: Select <strong>Sound (Radio)</strong> and hold your BF-F8HP mic near the speaker (with PTT or VOX) or connect an audio cable to key Morse on a legal amateur/GMRS channel.
            </div>
          </div>

          {/* RX Panel */}
          <div className="panel stack">
            <div className="row-between">
              <div className="row">
                {rxMode === 'audio' ? (
                  <Mic size={20} style={{ color: 'var(--accent)' }} />
                ) : (
                  <Camera size={20} style={{ color: 'var(--accent)' }} />
                )}
                <h2 style={{ margin: 0 }}>Decode Morse (RX)</h2>
              </div>

              <div className="segmented" role="group" aria-label="Receive input source">
                <button className={rxMode === 'audio' ? 'active' : ''} onClick={() => handleSwitchRxMode('audio')}>
                  Sound (Radio / Mic)
                </button>
                <button className={rxMode === 'camera' ? 'active' : ''} onClick={() => handleSwitchRxMode('camera')}>
                  Light (Camera)
                </button>
              </div>
            </div>

            {rxError && <div className="status-text-danger">{rxError}</div>}

            {rxMode === 'camera' ? (
              <div style={{ position: 'relative', background: 'var(--bg-canvas)', borderRadius: 8, overflow: 'hidden', minHeight: 165 }}>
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
                  <div className="muted" style={{ padding: '2.25rem 1.25rem', textAlign: 'center' }}>
                    Point your webcam at a blinking flashlight or screen, center it in the reticle, and match the WPM slider to the sender.
                  </div>
                )}
              </div>
            ) : (
              <div style={{ background: 'var(--bg-canvas)', borderRadius: 8, padding: '1rem' }}>
                <div className="row-between tabular">
                  <span className="muted">CW tone band (400–1200 Hz)</span>
                  <span className={signalLevel >= audioThreshold ? 'status-text-ok' : 'muted'}>
                    {rxActive
                      ? detectedHz > 0
                        ? `Peak ${detectedHz} Hz · Level ${signalLevel}/255`
                        : `Listening... Level ${signalLevel}/255`
                      : 'Microphone idle'}
                  </span>
                </div>
                <div className="progress-track" style={{ height: 12, marginTop: '0.6rem' }}>
                  <div
                    className={`progress-fill ${signalLevel >= audioThreshold ? '' : 'warn'}`}
                    style={{ width: `${Math.min(100, Math.round((signalLevel / 255) * 100))}%` }}
                  />
                </div>
                <div className="muted" style={{ marginTop: '0.6rem', fontSize: '0.8125rem' }}>
                  Hold your BF-F8HP speaker near your PC microphone (or plug in an audio-in cable). Adjust threshold just above room noise.
                </div>
              </div>
            )}

            <div className="grid-2">
              <div>
                <label className="field-label tabular">
                  {rxMode === 'camera' ? 'Light' : 'Audio'} threshold ({activeThreshold}) · Live: {signalLevel}
                </label>
                <input
                  type="range"
                  min={50}
                  max={245}
                  value={activeThreshold}
                  onChange={(e) =>
                    rxMode === 'camera'
                      ? setCamThreshold(Number(e.target.value))
                      : setAudioThreshold(Number(e.target.value))
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                <button className={rxActive ? 'btn-danger' : 'btn-primary'} onClick={toggleRx}>
                  {rxActive
                    ? 'Stop listening'
                    : rxMode === 'audio'
                      ? 'Start mic CW decoder'
                      : 'Start camera decoder'}
                </button>
                <button className="btn-subtle" onClick={() => setRxRawMorse('')}>
                  Clear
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
            <div className="row-between">
              <div className="row">
                <button className="btn-subtle" onClick={() => runLint(csvText)}>
                  <Radio size={15} /> Analyze CSV
                </button>
                <button className="btn-primary" onClick={runAutoFix} disabled={!csvText.trim()}>
                  <Wrench size={15} /> Auto-fix issues
                </button>
                {fixedCsv && (
                  <button className="btn-subtle" onClick={downloadFixedCsv}>
                    <Download size={15} /> Save fixed CSV
                  </button>
                )}
              </div>

              <label className="task-item" style={{ alignItems: 'center', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  className="task-check"
                  checked={lockLineATx}
                  onChange={(e) => setLockLineATx(e.target.checked)}
                />
                <span className="muted">Also RX-lock WA Line A GMRS channels (462.650 / 462.700)</span>
              </label>
            </div>
          </div>

          {fixChanges.length > 0 && (
            <div
              className="panel stack"
              style={{ borderColor: 'var(--status-ok)', background: 'var(--status-ok-soft)', gap: '0.6rem' }}
            >
              <div className="row-between">
                <h2 style={{ margin: 0 }}>Applied {fixChanges.length} automatic fix(es)</h2>
                <button className="btn-primary" onClick={downloadFixedCsv}>
                  <Download size={15} /> Download {loadedFilename.replace(/\.csv$/i, '')}-fixed.csv
                </button>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                {fixChanges.map((c, idx) => (
                  <li key={idx} style={{ fontSize: 'var(--text-sm)', marginBottom: '0.2rem' }}>
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          )}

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
    </div>
  );
}
