// Otočný výběr ve stylu iPhonu (datum i čas).
(() => {
  const H = 40;
  const dialog = document.getElementById('wheel-dialog');
  const box = dialog.querySelector('.wheels');
  let done = null;

  function column(label, values, selected, format) {
    const el = document.createElement('div');
    el.className = 'wheel';
    el.tabIndex = 0;
    el.setAttribute('role', 'spinbutton');
    el.setAttribute('aria-label', label);
    let items = values;
    const index = () => Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / H)));
    const announce = () => {
      el.setAttribute('aria-valuenow', items[index()]);
      el.setAttribute('aria-valuetext', format(items[index()]));
    };
    const go = (i, smooth) => el.scrollTo({ top: i * H, behavior: smooth ? 'smooth' : 'auto' });
    const fill = (list) => {
      items = list;
      el.replaceChildren(...list.map((v, i) => {
        const item = document.createElement('div');
        item.textContent = format(v);
        item.onclick = () => go(i, true);
        return item;
      }));
    };
    fill(values);
    el.addEventListener('scroll', announce);
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      go(index() + (e.key === 'ArrowDown' ? 1 : -1));
    });
    return {
      el,
      value: () => items[index()],
      set: (v) => { go(Math.max(0, items.indexOf(v))); announce(); },
      refill: (list) => {
        if (list.length === items.length && list[0] === items[0]) return;
        const v = items[index()];
        fill(list);
        go(Math.max(0, list.indexOf(Math.max(list[0], Math.min(v, list[list.length - 1])))));
        announce();
      },
      initial: selected,
    };
  }

  const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);

  function open(title, columns, read, callback, separator) {
    document.getElementById('wheel-title').textContent = title;
    const mark = () => Object.assign(document.createElement('span'), { className: 'wheel-sep', textContent: separator, ariaHidden: 'true' });
    box.replaceChildren(...columns.flatMap((c, i) => (i ? [mark(), c.el] : [c.el])));
    dialog.showModal();
    columns.forEach((c) => c.set(c.initial)); // až po zobrazení, jinak nelze posouvat
    done = () => callback(read());
  }

  dialog.addEventListener('click', (e) => {
    const action = e.target.dataset.wheel;
    if (action === 'ok') done();
    if (action || e.target === dialog) dialog.close();
  });

  window.Wheel = {
    time(current, callback) {
      const [h, m] = (current || '12:00').split(':').map(Number);
      const cols = [
        column('Hodiny', range(0, 24), h, window.App.pad),
        column('Minuty', range(0, 60), m, window.App.pad),
      ];
      open('Vyberte čas', cols, () => `${window.App.pad(cols[0].value())}:${window.App.pad(cols[1].value())}`, callback, ':');
    },
    date(current, callback) {
      // nabídka jen od dneška nejvýše rok dopředu
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const last = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
      let chosen = first;
      if (current) {
        const [dd, mm, yy] = current.split('.').map(Number);
        chosen = new Date(Math.min(last, Math.max(first, new Date(yy, mm - 1, dd))));
      }
      const [d, m, y] = [chosen.getDate(), chosen.getMonth() + 1, chosen.getFullYear()];
      const between = (from, to) => range(from, to - from + 1);
      const months = (yy) => between(yy === first.getFullYear() ? first.getMonth() + 1 : 1, yy === last.getFullYear() ? last.getMonth() + 1 : 12);
      const days = (yy, mm) => {
        const edge = (date) => yy === date.getFullYear() && mm === date.getMonth() + 1;
        return between(edge(first) ? first.getDate() : 1, edge(last) ? last.getDate() : new Date(yy, mm, 0).getDate());
      };
      const day = column('Den', days(y, m), d, window.App.pad);
      const month = column('Měsíc', months(y), m, window.App.pad);
      const year = column('Rok', between(first.getFullYear(), last.getFullYear()), y, String);
      const sync = () => { month.refill(months(year.value())); day.refill(days(year.value(), month.value())); };
      month.el.addEventListener('scroll', sync);
      year.el.addEventListener('scroll', sync);
      open('Vyberte datum', [day, month, year],
        () => { sync(); return window.App.formatDate(new Date(year.value(), month.value() - 1, day.value())); }, callback, '.');
    },
  };
})();
