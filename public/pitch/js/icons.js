// Iconos y formas del tipo de diapositivas, redibujados localmente.
const ICONS = {
  Globe:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  Home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  Book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  Chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  Trust:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  Lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  PaperPlane:'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  CheckCircle:'<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  Settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  Database:'<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
  Link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  Activity:'<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  Users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'
};
customElements.define('x-icon', class extends HTMLElement { connectedCallback(){
  this.style.display='inline-flex'; this.style.flex='none';
  this.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[this.getAttribute('name')]||''}</svg>`; }});
customElements.define('x-shape', class extends HTMLElement { connectedCallback(){
  this.style.display='inline-block'; this.style.flex='none';
  const k=this.getAttribute('kind');
  if(k==='ellipse') this.style.borderRadius='50%';
  if(k==='arrow-right') this.style.clipPath='polygon(0 35%,70% 35%,70% 0,100% 50%,70% 100%,70% 65%,0 65%)';
}});
