/**
 * Reusable PARA Floating Spherical Companion Component
 * Usage:
 *   const orb = createParaOrb(el, { size: 'md', state: 'idle' });
 *   orb.setState('thinking');
 * Or HTML: <para-orb size="lg" state="idle"></para-orb>
 */

export function createParaOrb(container, { size = 'md', state = 'idle', label = 'PARA AI Companion' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'para-orb-wrap';
  wrap.setAttribute('data-size', size);
  wrap.setAttribute('data-state', state);
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', label);

  wrap.innerHTML = `
    <div class="para-orb-aura"></div>
    <div class="para-orb-ring"></div>
    <div class="para-orb-body">
      <div class="para-orb-visor">
        <span class="para-orb-eye"></span>
        <span class="para-orb-eye"></span>
      </div>
    </div>
    <div class="para-orb-shadow"></div>
  `;

  if (container) {
    container.innerHTML = '';
    container.appendChild(wrap);
  }

  return {
    element: wrap,
    setState(nextState) {
      wrap.setAttribute('data-state', nextState || 'idle');
    },
    setSize(nextSize) {
      wrap.setAttribute('data-size', nextSize || 'md');
    }
  };
}

class ParaOrbElement extends HTMLElement {
  static get observedAttributes() {
    return ['size', 'state'];
  }

  connectedCallback() {
    this._render();
  }

  attributeChangedCallback(name, _oldVal, newVal) {
    if (!this._instance) return;
    if (name === 'size') this._instance.setSize(newVal);
    if (name === 'state') this._instance.setState(newVal);
  }

  _render() {
    if (this._instance) return;
    this._instance = createParaOrb(this, {
      size: this.getAttribute('size') || 'md',
      state: this.getAttribute('state') || 'idle'
    });
  }
}

if (!customElements.get('para-orb')) {
  customElements.define('para-orb', ParaOrbElement);
}
