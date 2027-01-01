// Browser-only helpers. The measuring code and its result format are shared with iOS.
(() => {
  const find = id => document.getElementById(id);
  const guide = find('guide');
  if (guide) {
    const showGuide = () => {
      if (location.hash === '#guide' && !guide.open) guide.showModal();
    };
    window.addEventListener('hashchange', showGuide);
    guide.addEventListener('close', () => {
      if (location.hash === '#guide') history.replaceState(null, '', '#measure');
    });
    find('closeGuide').addEventListener('click', () => guide.close());
    showGuide();

    const input = find('file'), drop = find('pickBtn');
    const progress = document.querySelector('.progress');
    document.querySelector('.pose').addEventListener('change', e => {
      find('poseHelp').hidden = e.target.value !== 'down';
    });
    input.addEventListener('change', () => {
      if (input.files.length) {
        progress.hidden = false;
        find('to3d').hidden = true;
        find('manualOut').textContent = '';
      }
    }, {capture: true});
    drop.addEventListener('dragover', e => {
      e.preventDefault();
      drop.classList.add('dragging');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('dragging');
      const files = e.dataTransfer.files;
      if (files.length !== 1 || !/\.zip$/i.test(files[0].name)) {
        progress.hidden = false;
        find('fname').textContent = '';
        find('prog').style.width = '0';
        find('status').textContent = 'เลือกไฟล์ ZIP จาก Stray Scanner ครั้งละ 1 ไฟล์';
        return;
      }
      input.files = files;
      input.dispatchEvent(new Event('change'));
    });
    const next = find('to3d');
    new MutationObserver(() => {
      if (!next.hidden) next.scrollIntoView({block: 'nearest'});
    }).observe(next, {attributes: true, attributeFilter: ['hidden']});
  }

  const file = find('handFile');
  if (file) {
    document.querySelector('label[for=handFile]').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        file.click();
      }
    });
    const tryMouse = find('tryMouse');
    tryMouse.addEventListener('click', () => {
      const model = window.__hand?.hand;
      if (!model) {
        find('handErr').textContent = 'รอให้โหลดโมเดลมือเสร็จก่อน แล้วลองอีกครั้ง';
        return;
      }
      // Keep the same model inputs in this tab, including any individual finger edits.
      const values = [model.length, model.width,
        ...['thumb', 'index', 'middle', 'ring', 'little'].map(key => model.fingers[key].len)];
      try {
        const {summary, shape} = window.__hand.values;
        sessionStorage.setItem('fit-hand', JSON.stringify({sizes:values, values:{summary,shape}}));
        location.href = 'index.html#my-mouse';
      } catch {
        find('handErr').textContent = 'เบราว์เซอร์ไม่อนุญาตให้ส่งขนาดมือระหว่างหน้า';
      }
    });
    const views = find('views');
    const mark = current => {
      for (const b of views.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b === current);
    };
    views.addEventListener('click', e => {
      if (e.target.dataset.view) mark(e.target);
    });
    find('view').addEventListener('pointerdown', () => mark(null));
    find('bend').addEventListener('input', e => { find('angle').value = e.target.value + '%'; });
    const sizes = find('sizes');
    const filter = find('filter');
    function filterRows() {
      const key = filter.value;
      let section = 'hand';
      for (const row of sizes.rows) {
        if (row.classList.contains('grp')) section = row.nextElementSibling.dataset.key.split('_')[0];
        row.hidden = key !== 'all' && section !== key;
      }
    }
    filter.addEventListener('change', filterRows);
    new MutationObserver(filterRows).observe(sizes, {childList: true});
  }
})();
