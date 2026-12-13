// Našeptávač adres: pod polem nabízí místa podle toho, co zákazník píše.
(() => {
  document.querySelectorAll('[name=pickup],[name=destination]').forEach((input, n) => {
    const list = document.createElement('ul');
    list.className = 'suggest';
    list.id = `suggest-${n}`;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    input.closest('label').after(list);
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-controls', list.id);
    let timer, active = -1, picking = false, version = 0;

    const close = () => { clearTimeout(timer); version++; list.hidden = true; list.replaceChildren(); active = -1; };
    const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Služba někdy vrátí název bez háčků a čárek. Co zákazník napsal s diakritikou, ponecháme tak, jak to napsal.
    const keepTyped = (label) => {
      const typed = (input.dataset.typed || '').trim();
      if (typed && plain(label).startsWith(plain(typed)) && label.normalize('NFC').length >= typed.length) {
        return typed + label.slice(typed.length);
      }
      return label;
    };
    const choose = (text) => {
      text = keepTyped(text);
      close();
      picking = true;
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      picking = false;
    };
    const show = (places) => {
      list.replaceChildren(...places.map((text) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.textContent = text;
        li.addEventListener('pointerdown', (e) => e.preventDefault()); // pole neztratí kurzor
        li.addEventListener('click', () => choose(text));
        return li;
      }));
      active = -1;
      list.hidden = !places.length;
    };

    input.addEventListener('input', () => {
      if (picking) return;
      close();
      const text = input.value.trim();
      input.dataset.typed = text;
      if (text.length < 3) return;
      const mine = version;
      timer = setTimeout(async () => {
        try {
          const data = await window.App.api(`/api/suggest?text=${encodeURIComponent(text)}`);
          if (mine === version && document.activeElement === input) show(data.places || []);
        } catch { /* bez nápovědy lze adresu dopsat ručně */ }
      }, 400);
    });
    input.addEventListener('keydown', (e) => {
      const items = [...list.children];
      if (e.key === 'Escape') return close();
      if (!items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1) + items.length) % items.length;
        items.forEach((li, i) => li.setAttribute('aria-selected', i === active));
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        choose(items[active].textContent);
      }
    });
    // křížek vpravo v poli: smaže celou adresu
    const wrap = document.createElement('span');
    wrap.className = 'clearable';
    input.replaceWith(wrap);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'clear-btn';
    clear.setAttribute('aria-label', 'Smazat adresu');
    clear.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    wrap.append(input, clear);
    const sync = () => { clear.hidden = !input.value; };
    sync();
    input.addEventListener('input', sync);
    clear.addEventListener('pointerdown', (e) => e.preventDefault()); // pole neztratí kurzor
    clear.addEventListener('click', () => {
      close();
      input.value = '';
      input.dataset.typed = '';
      sync();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
    });
    // zavřít se zpožděním: jinak se tlačítko pod seznamem posune dřív, než na něj dopadne klepnutí
    input.addEventListener('blur', () => { clearTimeout(timer); version++; timer = setTimeout(close, 300); });
    input.addEventListener('focus', () => clearTimeout(timer));
  });
})();

// Prohození místa vyzvednutí a cíle jedním klepnutím
(() => {
  const dest = document.querySelector('#calc [name=destination]');
  const pick = document.querySelector('#calc [name=pickup]');
  if (!dest || !pick) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'swap';
  btn.textContent = '⇅ Prohodit adresy';
  btn.setAttribute('aria-label', 'Prohodit místo vyzvednutí a cílovou adresu');
  const after = dest.closest('label').nextElementSibling;
  (after && after.classList.contains('suggest') ? after : dest.closest('label')).after(btn);
  btn.addEventListener('click', () => {
    const a = pick.value, b = dest.value;
    pick.value = b; dest.value = a;
    pick.dataset.typed = b; dest.dataset.typed = a;
    [pick, dest].forEach((el) => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
})();
