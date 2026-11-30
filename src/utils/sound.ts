// Reliable Web Audio notification tones with iOS Safari gesture unlock support

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!audioUnlocked) {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
    }
  } catch {
    // ignore Web Audio restrictions
  }
}

export function initAudioUnlocker(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => unlockAudio();
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('touchstart', handler, { passive: true });
  window.addEventListener('keydown', handler, { passive: true });
  return () => {
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('touchstart', handler);
    window.removeEventListener('keydown', handler);
  };
}

function playToneSequence(
  notes: Array<{ freq: number; delay: number; duration: number; volume?: number; type?: OscillatorType }>
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const baseTime = ctx.currentTime + 0.02;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type || 'triangle';
      osc.frequency.setValueAtTime(note.freq, baseTime + note.delay);
      const start = baseTime + note.delay;
      const end = start + note.duration;
      const vol = note.volume ?? 0.24;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(vol, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // ignore playback errors
  }
}

export function playOrderConfirmedSound(): void {
  // Bright celebratory cafe chime (F5 -> A5 -> C6 -> F6)
  playToneSequence([
    { freq: 698.46, delay: 0, duration: 0.22, volume: 0.26, type: 'triangle' },
    { freq: 880.0, delay: 0.12, duration: 0.22, volume: 0.28, type: 'triangle' },
    { freq: 1046.5, delay: 0.24, duration: 0.28, volume: 0.3, type: 'triangle' },
    { freq: 1396.91, delay: 0.38, duration: 0.45, volume: 0.28, type: 'sine' },
  ]);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([110, 55, 160]);
    } catch {
      // ignore vibration restriction
    }
  }
}

export function playPaymentVerifiedSound(): void {
  // Crisp 3-note chime (C6 -> E6 -> G6)
  playToneSequence([
    { freq: 1046.5, delay: 0, duration: 0.16, volume: 0.24, type: 'sine' },
    { freq: 1318.51, delay: 0.1, duration: 0.18, volume: 0.26, type: 'sine' },
    { freq: 1567.98, delay: 0.2, duration: 0.36, volume: 0.28, type: 'sine' },
  ]);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([80, 40, 110]);
    } catch {
      // ignore
    }
  }
}

export function playAdminAlertSound(): void {
  // Clean single notification message chime (G5 -> C6 -> E6)
  playToneSequence([
    { freq: 783.99, delay: 0, duration: 0.14, volume: 0.3, type: 'sine' },
    { freq: 1046.5, delay: 0.11, duration: 0.16, volume: 0.32, type: 'triangle' },
    { freq: 1318.51, delay: 0.22, duration: 0.32, volume: 0.34, type: 'sine' },
  ]);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([90, 45, 120]);
    } catch {
      // ignore
    }
  }
}

export function playUnpaidChime(): void {
  // Crisp two-phrase notification chime for unpaid payment reminder
  playToneSequence([
    { freq: 1046.5, delay: 0, duration: 0.14, volume: 0.32, type: 'triangle' },
    { freq: 1318.51, delay: 0.13, duration: 0.14, volume: 0.32, type: 'triangle' },
    { freq: 1567.98, delay: 0.26, duration: 0.26, volume: 0.34, type: 'sine' },
  ]);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 150]);
    } catch {
      // ignore vibration restriction
    }
  }
}

export function stopUnpaidVoiceAlert(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function buildUnpaidAlertMessage(opts: {
  text?: string;
  lang?: 'km' | 'en';
  tableNum?: string | number;
  amountUsd?: number;
  customerName?: string;
}): string {
  const tableLabel =
    opts.tableNum !== undefined && String(opts.tableNum).trim() !== ''
      ? String(opts.tableNum).trim()
      : '';
  const amtStr = Number.isFinite(Number(opts.amountUsd))
    ? Number(opts.amountUsd).toFixed(2)
    : '0.00';
  const custName = (opts.customerName || '').trim();
  const custom = (opts.text || '').trim();
  if (custom) {
    return custom
      .replace(/\{table\}/gi, tableLabel || '1')
      .replace(/\{amount\}/gi, amtStr)
      .replace(/\{name\}/gi, custName || (opts.lang === 'en' ? 'Customer' : 'ភ្ញៀវ'));
  }
  if (opts.lang === 'en') {
    return tableLabel
      ? `Excuse me, customer at Table ${tableLabel}, please remember to complete your payment of $${amtStr} before leaving. Thank you.`
      : `Excuse me${custName ? ` ${custName}` : ''}, please remember to complete your payment of $${amtStr}. Thank you.`;
  }
  return tableLabel
    ? `សូមអភ័យទោស ភ្ញៀវតុលេខ ${tableLabel} ភ្លេចទូទាត់ប្រាក់ $${amtStr} ហើយ សូមមេត្តាអញ្ជើញគិតលុយផង។ សូមអរគុណ!`
    : `សូមអភ័យទោស ភ្ញៀវ${custName ? ` ${custName}` : ''} ភ្លេចទូទាត់ប្រាក់ $${amtStr} ហើយ សូមមេត្តាអញ្ជើញគិតលុយផង។ សូមអរគុណ!`;
}
