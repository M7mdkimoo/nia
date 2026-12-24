/* Frames: the one thing points buy. Pure rendering here; the shop state lives in
   progress.js and the server is the only authority on balance, price and ownership. */
(() => {
  'use strict';
  const FRAMES = [
    { id: 'rule',    price: 0 },
    { id: 'arch',    price: 60 },
    { id: 'band',    price: 120 },
    { id: 'stamp',   price: 240 },
    { id: 'corners', price: 400 },
    { id: 'laurel',  price: 600 }
  ];
  const MARKS = {
    rule:  '<circle cx="39" cy="39" r="34" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="39" cy="39" r="29.5" fill="none" stroke="currentColor" stroke-width=".7" opacity=".55"/>',
    arch:  '<rect x="12" y="5" width="54" height="68" rx="27" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="17" y="10" width="44" height="58" rx="22" fill="none" stroke="currentColor" stroke-width=".7" opacity=".55"/>',
    band:  '<circle cx="39" cy="39" r="33" fill="none" stroke="currentColor" stroke-width="4.5" opacity=".26"/><circle cx="39" cy="39" r="33" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" transform="rotate(-90 39 39)" stroke-dasharray="0 207.3"/>',
    stamp: '<circle cx="39" cy="39" r="34" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.6 4.4" stroke-linecap="round"/><circle cx="39" cy="39" r="29" fill="none" stroke="currentColor" stroke-width=".7" opacity=".5"/>',
    corners:'<path d="M12 26V14a2 2 0 0 1 2-2h12M54 12h12a2 2 0 0 1 2 2v12M66 52v12a2 2 0 0 1-2 2H52M26 66H14a2 2 0 0 1-2-2V52" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    laurel:'<circle cx="39" cy="39" r="34" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M20 30c-5 5-5 14 0 19M58 30c5 5 5 14 0 19" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M16.5 36c-2 2-2 5 0 7M61.5 36c2 2 2 5 0 7" fill="none" stroke="currentColor" stroke-width=".8" opacity=".6"/>'
  };
  /* Avatars are printer's marks, not characters: the same hairline ink as the frames,
     so a screen of both still looks like one book. */
  const AVATARS = [
    { id: 'sun',   price: 40 },
    { id: 'moon',  price: 40 },
    { id: 'leaf',  price: 80 },
    { id: 'wave',  price: 140 },
    { id: 'bird',  price: 200 },
    { id: 'quill', price: 300 }
  ];
  const MARKS_AVATAR = {
    sun:   '<circle cx="39" cy="39" r="10" fill="none" stroke="currentColor" stroke-width="1.3"/>'
         + [0,45,90,135,180,225,270,315].map(a=>{const r=a*Math.PI/180;const x1=39+15*Math.cos(r),y1=39+15*Math.sin(r),x2=39+21*Math.cos(r),y2=39+21*Math.sin(r);
             return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>`;}).join(''),
    moon:  '<path d="M47 23a17 17 0 1 0 5 30 13.5 13.5 0 1 1-5-30z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    leaf:  '<path d="M39 62c0-15 7-24 18-28-2 14-8 23-18 28z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>'
         + '<path d="M39 62c0-11-4-18-13-22 1 11 5 18 13 22z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>'
         + '<path d="M39 63v-9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
    wave:  '<path d="M23 33c5-6 11-6 16 0s11 6 16 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'
         + '<path d="M23 43c5-6 11-6 16 0s11 6 16 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'
         + '<path d="M23 53c5-6 11-6 16 0s11 6 16 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    bird:  '<path d="M22 47c6-9 13-9 17-2 4-7 11-7 17 2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'
         + '<path d="M30 55c6 3 12 3 18 0" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
    quill: '<path d="M54 24c-15 2-23 11-25 26l-2 7 7-2c15-2 22-11 20-31z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>'
         + '<path d="M27 57l15-15" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>'
  };
  const CIRC = 2 * Math.PI * 33;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* The band is the only frame that moves: it fills with days kept up, never with points. */
  function bandInk(days) {
    const share = Math.max(0, Math.min(1, (Number(days) || 0) / 30));
    return `stroke-dasharray="${(CIRC * share).toFixed(1)} ${CIRC.toFixed(1)}"`;
  }

  function avatar({ id = null, size = 30 } = {}) {
    if (!MARKS_AVATAR[id]) return '';
    return `<span class="mark" style="width:${size}px;height:${size}px"><svg viewBox="0 0 78 78" aria-hidden="true">${MARKS_AVATAR[id]}</svg></span>`;
  }

  function html({ frame = 'rule', mono = '', days = 0, inside = true, size = null, avatarId = null, photoSrc = null } = {}) {
    const id = MARKS[frame] ? frame : 'rule';
    let mark = MARKS[id];
    if (id === 'band') mark = mark.replace('stroke-dasharray="0 207.3"', bandInk(days));
    const style = size ? ` style="width:${size}px;height:${size}px;flex-basis:${size}px"` : '';
    const label = inside && size === null
      ? `<span class="days"><b>${Number(days) || 0}</b></span>`
      : '';
    return `<span class="fr${inside ? ' inside' : ''}"${style} data-frame="${id}">`
      + `<svg viewBox="0 0 78 78" aria-hidden="true">${mark}</svg>`
      + (photoSrc ? `<span class="mark photo"><img alt="" src="${esc(photoSrc)}"></span>`
         : avatarId ? avatar({ id: avatarId, size: Math.round((size || 88) * 0.44) })
         : `<span class="mono">${esc(mono)}</span>`)
      + (photoSrc || avatarId ? '' : label) + '</span>';
  }

  function mark({ id = null, size = 40 } = {}) {
    const inner = MARKS_AVATAR[id] || '';
    return `<span class="mark plain" style="width:${size}px;height:${size}px"><svg viewBox="0 0 78 78" aria-hidden="true">${inner}</svg></span>`;
  }

  window.LemmaFrames = Object.freeze({ list: FRAMES, avatars: AVATARS, html, avatar, mark, bandInk });
})();
