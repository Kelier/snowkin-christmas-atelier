const ORNAMENT = '<path d="M12 2v3m-2 1h4v2h-4z"/><circle cx="12" cy="15" r="7.3"/><path d="m12 10 .95 3.65L16 15l-3.05 1.1L12 20l-.95-3.9L8 15l3.05-1.35z"/>';
const SYMBOLS = {
  ornament: ORNAMENT,
  adjust:'<path d="M3 7h7m4 0h7M3 17h11m4 0h3"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  forward: '<path d="M4 12h14m-5-5 5 5-5 5"/>',
  back: '<path d="M20 12H6m5-5-5 5 5 5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  eye: '<path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.4"/>',
  hang: '<path d="M10 5a2.4 2.4 0 0 1 4.8 0c0 2-2.8 2.5-2.8 4.5V12M8 13l4-1.5 4 1.5 1 5-5 3-5-3z"/>',
  ring: '<ellipse cx="12" cy="13" rx="9" ry="4.7" transform="rotate(-18 12 13)"/><circle cx="5" cy="16.3" r="1.6" fill="currentColor" stroke="none"/>',
  sun: '<path d="M4 19h16M5 15a7 7 0 0 1 14 0M12 3v3M3 7l2.4 2M21 7l-2.4 2"/>',
  spiral: '<path d="M12 3c4 0 5 2.5 1 3.8S5 8.6 6.4 10.5s11.9-.1 12 2.6S4 15.2 4.5 18s12.3 1.7 16.4-.6"/>',
  vacant: '<path d="M12 4v5M8 12a5 5 0 1 0 8 0" stroke-dasharray="2 3"/>',
} as const;
export type AssemblySymbol=keyof typeof SYMBOLS;
/** 输出装配和近看共用的线描符号，文字标签负责传达语义。 */
export function symbol(name:AssemblySymbol):string{
  return '<svg class="assembly-symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">'+SYMBOLS[name]+'</svg>';
}
