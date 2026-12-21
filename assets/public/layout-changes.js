/* Homepage controls and the straight About Me connections. */
(() => {
 'use strict';
 if (!document.body.classList.contains('mg-home')) return;
 // The contact action now belongs to the four-item navigation.
 document.querySelector('.approved-menu-contact')?.remove();
 const demo = document.getElementById('offer-app');
 const guideButton = document.querySelector('[data-offer-intro-guide]');
 let ready = false, pendingGuide = false;
 function openGuide() {
  if (!ready) {
   pendingGuide = true;
   demo?.contentWindow?.postMessage({channel:'mg-real-app',type:'request-ready'}, location.origin);
   return;
  }
  demo?.contentWindow?.postMessage({channel:'mg-real-app',type:'intro-guide'}, location.origin);
 }
 guideButton?.addEventListener('click', openGuide);
 document.querySelector('[data-reset-offer-app]')?.addEventListener('click', () => { ready = false; pendingGuide = false; });
 window.addEventListener('message', event => {
  if (event.source !== demo?.contentWindow || event.origin !== location.origin || event.data?.channel !== 'mg-real-app' || event.data.type !== 'ready') return;
  ready = true;
  if (pendingGuide) { pendingGuide = false; openGuide(); }
 });
 const container = document.querySelector('.about-chosen-inner');
 const notes = document.querySelector('.about-chosen-notes');
 const conclusion = document.querySelector('.about-conclusion');
 if (!container || !notes || !conclusion) return;
 const ns = 'http://www.w3.org/2000/svg';
 const svg = document.createElementNS(ns,'svg');
 svg.classList.add('about-connection-lines');
 svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
 const path = document.createElementNS(ns,'path');
 path.setAttribute('fill','none'); path.setAttribute('stroke','currentColor');
 path.setAttribute('stroke-width','1'); path.setAttribute('vector-effect','non-scaling-stroke');
 svg.append(path); container.prepend(svg);
 let frame = 0;
 function draw() {
  frame = 0;
  const bounds = container.getBoundingClientRect();
  const firstHeading = notes.querySelector('article > h3');
  if (!firstHeading) return;
  const heading = firstHeading.getBoundingClientRect();
  const end = conclusion.getBoundingClientRect();
  const railX = notes.getBoundingClientRect().left - bounds.left;
  const top = heading.top - bounds.top;
  const bottom = end.top - bounds.top + parseFloat(getComputedStyle(conclusion).lineHeight) / 2;
  const tip = end.left - bounds.left - 7;
  let d = `M ${railX} ${top} V ${bottom} H ${tip}`;
  for (const section of notes.querySelectorAll('article > h3')) {
   const r = section.getBoundingClientRect();
   const y = r.top - bounds.top + parseFloat(getComputedStyle(section).lineHeight) / 2;
   d += ` M ${railX} ${y} H ${r.left-bounds.left-7}`;
  }
  // The arrowhead sits on the text side beside the final bold sentence.
  d += ` M ${tip-5} ${bottom-4} L ${tip} ${bottom} L ${tip-5} ${bottom+4}`;
  svg.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
  path.setAttribute('d', d);
 }
 function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
 const observer = new ResizeObserver(schedule);
 observer.observe(container); observer.observe(conclusion);
 window.addEventListener('resize', schedule);
 document.fonts?.ready.then(schedule);
 schedule();
})();
