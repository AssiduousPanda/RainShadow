export const MORSE_MAP: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '/': '-..-.', '?': '..--..', '.': '.-.-.-', ',': '--..--',
};

export const REVERSE_MORSE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([k, v]) => [v, k])
);

export interface MorsePulse {
  lit: boolean;
  units: number;
}

export function encodeToMorseString(text: string): string {
  return text
    .toUpperCase()
    .trim()
    .split(/\s+/)
    .map((word) =>
      word
        .split('')
        .map((ch) => MORSE_MAP[ch] ?? '')
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean)
    .join(' / ');
}

export function encodeToPulses(text: string): MorsePulse[] {
  const pulses: MorsePulse[] = [];
  const words = text.toUpperCase().trim().split(/\s+/).filter(Boolean);

  words.forEach((word, wIdx) => {
    const chars = word.split('').filter((c) => Boolean(MORSE_MAP[c]));
    chars.forEach((ch, cIdx) => {
      const code = MORSE_MAP[ch];
      for (let i = 0; i < code.length; i++) {
        pulses.push({ lit: true, units: code[i] === '-' ? 3 : 1 });
        if (i < code.length - 1) {
          pulses.push({ lit: false, units: 1 });
        }
      }
      if (cIdx < chars.length - 1) {
        pulses.push({ lit: false, units: 3 });
      }
    });
    if (wIdx < words.length - 1) {
      pulses.push({ lit: false, units: 7 });
    }
  });
  return pulses;
}

export function decodeMorseSequence(sequence: string): string {
  return sequence
    .trim()
    .split(/\s*\/\s*/)
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .map((sym) => REVERSE_MORSE[sym] ?? '?')
        .join('')
    )
    .join(' ');
}
