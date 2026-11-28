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
  // Crisp, short 2-note service bell ding so speech starts cleanly right after
  playToneSequence([
    { freq: 1174.66, delay: 0, duration: 0.14, volume: 0.28, type: 'sine' },
    { freq: 1567.98, delay: 0.12, duration: 0.24, volume: 0.3, type: 'triangle' },
  ]);
}

let activeVoiceAudio: HTMLAudioElement | null = null;

export function playUnpaidChime(): void {
  // Urgent loud two-phrase attention chime for forgotten payment
  playToneSequence([
    { freq: 1046.5, delay: 0, duration: 0.14, volume: 0.34, type: 'triangle' },
    { freq: 1318.51, delay: 0.14, duration: 0.14, volume: 0.34, type: 'triangle' },
    { freq: 1567.98, delay: 0.28, duration: 0.22, volume: 0.36, type: 'triangle' },
    { freq: 1046.5, delay: 0.56, duration: 0.14, volume: 0.34, type: 'triangle' },
    { freq: 1318.51, delay: 0.7, duration: 0.14, volume: 0.34, type: 'triangle' },
    { freq: 1567.98, delay: 0.84, duration: 0.3, volume: 0.38, type: 'sine' },
  ]);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([150, 70, 150, 70, 240]);
    } catch {
      // ignore vibration restriction
    }
  }
}

export function stopUnpaidVoiceAlert(): void {
  if (activeVoiceAudio) {
    try {
      activeVoiceAudio.pause();
      activeVoiceAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeVoiceAudio = null;
  }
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
  const tableLabel = opts.tableNum !== undefined && String(opts.tableNum).trim() !== ''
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
      ? `Excuse me, customer at Table ${tableLabel}, please remember to complete your payment of ${amtStr} dollars before leaving. Thank you.`
      : `Excuse me${custName ? ` ${custName}` : ''}, please remember to complete your payment of ${amtStr} dollars. Thank you.`;
  }
  return tableLabel
    ? `សូមអភ័យទោស ភ្ញៀវតុលេខ ${tableLabel} ភ្លេចទូទាត់ប្រាក់ ${amtStr} ដុល្លារហើយ សូមមេត្តាអញ្ជើញគិតលុយផង។ សូមអរគុណ!`
    : `សូមអភ័យទោស ភ្ញៀវ${custName ? ` ${custName}` : ''} ភ្លេចទូទាត់ប្រាក់ ${amtStr} ដុល្លារហើយ សូមមេត្តាអញ្ជើញគិតលុយផង។ សូមអរគុណ!`;
}

export async function playUnpaidVoiceAlert(opts: {
  audioDataUri?: string;
  text?: string;
  lang?: 'km' | 'en';
  tableNum?: string | number;
  amountUsd?: number;
  customerName?: string;
  speakFallback?: boolean;
}): Promise<{ playedAudio: boolean; spokeTts: boolean }> {
  unlockAudio();
  stopUnpaidVoiceAlert();
  playUnpaidChime();

  let playedAudio = false;
  let spokeTts = false;

  const clip = (opts.audioDataUri || '').trim();
  if (clip && clip.startsWith('data:audio/') && typeof Audio !== 'undefined') {
    try {
      const audio = new Audio(clip);
      audio.volume = 1;
      activeVoiceAudio = audio;
      await new Promise<void>((resolve) => {
        window.setTimeout(() => {
          audio
            .play()
            .then(() => {
              playedAudio = true;
              audio.onended = () => {
                if (activeVoiceAudio === audio) activeVoiceAudio = null;
                resolve();
              };
              audio.onerror = () => {
                if (activeVoiceAudio === audio) activeVoiceAudio = null;
                resolve();
              };
            })
            .catch(() => {
              if (activeVoiceAudio === audio) activeVoiceAudio = null;
              resolve();
            });
        }, 420);
      });
    } catch {
      playedAudio = false;
    }
  }

  const shouldSpeak = !playedAudio && (opts.speakFallback ?? true);
  if (shouldSpeak && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const message = buildUnpaidAlertMessage(opts);
      const utter = new SpeechSynthesisUtterance(message);
      const targetLang = opts.lang === 'en' ? 'en-US' : 'km-KH';
      utter.lang = targetLang;
      utter.rate = 0.9;
      utter.pitch = 1.0;
      utter.volume = 1;

      const voices = window.speechSynthesis.getVoices?.() || [];
      if (voices.length > 0) {
        const preferred =
          voices.find((v) => v.lang.toLowerCase().startsWith(opts.lang === 'en' ? 'en' : 'km')) ||
          voices.find((v) => v.lang.toLowerCase().includes(opts.lang === 'en' ? 'en' : 'km'));
        if (preferred) utter.voice = preferred;
      }

      window.setTimeout(() => {
        try {
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }, 450);
      spokeTts = true;
    } catch {
      spokeTts = false;
    }
  }

  return { playedAudio, spokeTts };
}

export type OrderVoiceName = 'Kore' | 'Charon' | 'Puck';
export type OrderVoicePace = 'clear' | 'normal';

export interface OrderAnnouncementInput {
  id?: string;
  type: 'delivery' | 'dinein';
  items: Array<{ name: string; qty: number; options?: string }>;
  customer?: { name?: string; tableNum?: number | string };
}

export function buildOrderAnnouncementText(order: OrderAnnouncementInput, lang: 'km' | 'en' = 'km'): string {
  const cust = order.customer || {};
  const itemParts = (order.items || []).slice(0, 5).map((it) => {
    const qty = Math.max(1, Number(it.qty) || 1);
    const name = String(it.name || '').trim() || (lang === 'en' ? 'drink' : 'ភេសជ្ជៈ');
    return lang === 'en' ? `${qty}, ${name}` : `ចំនួន ${qty}, ${name}`;
  });
  const extra = Math.max(0, (order.items || []).length - 5);
  const itemsText =
    itemParts.length > 0
      ? `${itemParts.join('... ')}${extra > 0 ? (lang === 'en' ? `... plus ${extra} more` : `... និង ${extra} មុខទៀត`) : ''}`
      : lang === 'en'
        ? 'new items'
        : 'មុខទំនិញថ្មី';

  if (order.type === 'delivery') {
    const cname = String(cust.name || '').trim();
    if (lang === 'en') {
      return `New delivery order${cname ? ` for ${cname}` : ''}... ${itemsText}.`;
    }
    return `សូមជម្រាប! មានការកម្ម៉ង់ដឹកជញ្ជូនថ្មី...${cname ? ` ភ្ញៀវ ${cname}...` : ''} ${itemsText}។`;
  }

  const rawTable = String(cust.tableNum ?? '').trim();
  const isNumericTable = rawTable !== '' && /^\d+$/.test(rawTable);
  if (lang === 'en') {
    const loc = isNumericTable ? `Table ${rawTable}` : rawTable || 'Counter';
    return `New order... ${loc}... ${itemsText}.`;
  }
  const locKm = isNumericTable
    ? `តុលេខ ${rawTable}`
    : rawTable
      ? `តុ ${rawTable}`
      : 'នៅបញ្ជរ';
  return `សូមជម្រាប! មានការកម្ម៉ង់ថ្មី... ${locKm}... ${itemsText}។`;
}

const orderTtsAudioCache = new Map<string, string>();
let activeOrderVoiceAudio: HTMLAudioElement | null = null;
let activeOrderBufferSource: AudioBufferSourceNode | null = null;
let voiceQueueTail: Promise<unknown> = Promise.resolve();

function stopActiveOrderAudio(): void {
  if (activeOrderBufferSource) {
    try {
      activeOrderBufferSource.stop();
      activeOrderBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeOrderBufferSource = null;
  }
  if (activeOrderVoiceAudio) {
    try {
      activeOrderVoiceAudio.pause();
      activeOrderVoiceAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeOrderVoiceAudio = null;
  }
}

async function playAudioDataUriAsync(dataUri: string, playbackRate = 1): Promise<boolean> {
  if (!dataUri) return false;
  stopActiveOrderAudio();

  // Prefer Web Audio speech clarity chain (highpass + vocal presence + loudness compressor)
  const ctx = getAudioContext();
  if (ctx && typeof fetch !== 'undefined') {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const res = await fetch(dataUri);
      const arrBuf = await res.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrBuf);

      return await new Promise<boolean>((resolve) => {
        try {
          const source = ctx.createBufferSource();
          source.buffer = audioBuf;
          source.playbackRate.value = Math.min(1.15, Math.max(0.85, playbackRate));

          const highpass = ctx.createBiquadFilter();
          highpass.type = 'highpass';
          highpass.frequency.value = 135;

          const presence = ctx.createBiquadFilter();
          presence.type = 'peaking';
          presence.frequency.value = 2900;
          presence.Q.value = 1.0;
          presence.gain.value = 4.5;

          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -20;
          compressor.knee.value = 12;
          compressor.ratio.value = 4.5;
          compressor.attack.value = 0.003;
          compressor.release.value = 0.18;

          const boost = ctx.createGain();
          boost.gain.value = 1.48;

          source.connect(highpass);
          highpass.connect(presence);
          presence.connect(compressor);
          compressor.connect(boost);
          boost.connect(ctx.destination);

          activeOrderBufferSource = source;
          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            if (activeOrderBufferSource === source) activeOrderBufferSource = null;
            try {
              source.disconnect();
            } catch {
              // ignore
            }
            resolve(ok);
          };
          source.onended = () => finish(true);
          const safetyMs = Math.min(24000, Math.max(6000, Math.round((audioBuf.duration / source.playbackRate.value) * 1000) + 1500));
          window.setTimeout(() => finish(true), safetyMs);
          source.start(0);
        } catch {
          resolve(false);
        }
      });
    } catch {
      // Fallback seamlessly to HTMLAudioElement below
    }
  }

  if (typeof Audio === 'undefined') return false;
  return new Promise<boolean>((resolve) => {
    try {
      const audio = new Audio(dataUri);
      audio.volume = 1;
      audio.playbackRate = Math.min(1.15, Math.max(0.85, playbackRate));
      activeOrderVoiceAudio = audio;
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (activeOrderVoiceAudio === audio) activeOrderVoiceAudio = null;
        resolve(ok);
      };
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      window.setTimeout(() => done(true), 20000);
      audio.play().catch(() => done(false));
    } catch {
      resolve(false);
    }
  });
}

function speakWithBrowserSynthesis(text: string, lang: 'km' | 'en', rate = 0.9): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'en' ? 'en-US' : 'km-KH';
      utter.rate = rate;
      utter.pitch = 1.0;
      utter.volume = 1;

      const voices = window.speechSynthesis.getVoices?.() || [];
      if (voices.length > 0) {
        const preferred =
          voices.find((v) => v.lang.toLowerCase().startsWith(lang === 'en' ? 'en' : 'km')) ||
          voices.find((v) => v.lang.toLowerCase().includes(lang === 'en' ? 'en' : 'km'));
        if (preferred) utter.voice = preferred;
      }

      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      utter.onend = () => done(true);
      utter.onerror = () => done(false);
      window.setTimeout(() => done(true), 12000);
      window.speechSynthesis.speak(utter);
    } catch {
      resolve(false);
    }
  });
}

export function announceNewOrderVoice(opts: {
  order: OrderAnnouncementInput;
  lang?: 'km' | 'en';
  adminToken?: string | null;
  playChime?: boolean;
  customText?: string;
  voiceName?: OrderVoiceName;
  clarityMode?: OrderVoicePace;
}): Promise<{ spokenVia: 'gemini_tts' | 'speech_synthesis' | 'chime_only'; text: string }> {
  const lang = opts.lang === 'en' ? 'en' : 'km';
  const voiceName: OrderVoiceName = opts.voiceName || 'Kore';
  const clarityMode: OrderVoicePace = opts.clarityMode === 'normal' ? 'normal' : 'clear';
  const text = (opts.customText || '').trim() || buildOrderAnnouncementText(opts.order, lang);

  unlockAudio();
  if (opts.playChime !== false) {
    playAdminAlertSound();
  }

  const runTask = async (): Promise<{ spokenVia: 'gemini_tts' | 'speech_synthesis' | 'chime_only'; text: string }> => {
    // Brief gap so service bell finishes cleanly before spoken words begin
    await new Promise((r) => window.setTimeout(r, opts.playChime === false ? 30 : 420));

    const cacheKey = `${lang}:${voiceName}:${clarityMode}:${text}`;
    let dataUri = orderTtsAudioCache.get(cacheKey) || '';

    if (!dataUri && opts.adminToken) {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 9500) : null;
        const res = await fetch('/api/admin/ai/order-tts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opts.adminToken}`,
          },
          body: JSON.stringify({ text, lang, voiceName, clarityMode }),
          signal: ctrl?.signal,
        });
        if (timer) window.clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; audioDataUri?: string };
          if (data?.ok && data.audioDataUri && data.audioDataUri.startsWith('data:audio/')) {
            dataUri = data.audioDataUri;
            if (orderTtsAudioCache.size >= 40) {
              const oldest = orderTtsAudioCache.keys().next().value;
              if (oldest) orderTtsAudioCache.delete(oldest);
            }
            orderTtsAudioCache.set(cacheKey, dataUri);
          }
        }
      } catch {
        // fallback cleanly to browser speech synthesis
      }
    }

    if (dataUri) {
      const playbackRate = clarityMode === 'clear' ? 0.94 : 1.0;
      const played = await playAudioDataUriAsync(dataUri, playbackRate);
      if (played) return { spokenVia: 'gemini_tts', text };
    }

    const spoke = await speakWithBrowserSynthesis(text, lang, clarityMode === 'clear' ? 0.88 : 0.98);
    return { spokenVia: spoke ? 'speech_synthesis' : 'chime_only', text };
  };

  const chained = voiceQueueTail.then(runTask, runTask);
  voiceQueueTail = chained.catch(() => {});
  return chained;
}


