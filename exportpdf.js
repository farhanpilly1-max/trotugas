// ============================================================
// exportpdf.js — Ekspor Hasil ke PDF (jsPDF + html2canvas)
// FIX: inject CSS variables sebagai inline style agar
//      html2canvas bisa membaca warna dengan benar
// ============================================================

// ─────────────────────────────────────────────────────────────
// CSS VARIABLES — salin semua nilai dari style.css ke sini
// ─────────────────────────────────────────────────────────────
const CSS_VARS = {
  '--gold':        '#c9a84c',
  '--gold-light':  '#e8c97a',
  '--deep':        '#0a0f1e',
  '--panel':       '#111827',
  '--panel2':      '#1a2235',
  '--panel3':      '#0f1624',
  '--text':        '#e8e6e0',
  '--muted':       '#7a8499',
  '--border':      'rgba(201,168,76,0.2)',
  '--success':     '#4ade80',
  '--danger':      '#f87171',
  '--warn':        '#fbbf24',
};

// ─────────────────────────────────────────────────────────────
// INJECT CSS VARS ke elemen dan semua turunannya
// ─────────────────────────────────────────────────────────────
function injectCSSVars(el) {
  // Terapkan ke root element
  Object.entries(CSS_VARS).forEach(([k, v]) => el.style.setProperty(k, v));

  // Terapkan ke semua child elements
  el.querySelectorAll('*').forEach(child => {
    Object.entries(CSS_VARS).forEach(([k, v]) => child.style.setProperty(k, v));
  });
}

// ─────────────────────────────────────────────────────────────
// FUNGSI UTAMA EXPORT PDF
// ─────────────────────────────────────────────────────────────
async function exportToPDF(resultId, method, subtitle, filename, btnId) {
  const resultEl = document.getElementById(resultId);
  if (!resultEl || !resultEl.innerHTML.trim()) {
    alert('Belum ada hasil untuk diekspor. Selesaikan perhitungan terlebih dahulu.');
    return;
  }

  // Cek library tersedia
  if (typeof window.jspdf === 'undefined' || typeof html2canvas === 'undefined') {
    alert('Library PDF belum siap. Pastikan koneksi internet aktif dan coba lagi.');
    return;
  }

  // Tampilkan loading di tombol
  const btn = btnId
    ? document.getElementById(btnId)
    : (document.getElementById('btnExportPDF') || document.getElementById('btnPdfSimplex') || document.getElementById('btnPdfPersamaan') || document.getElementById('btnPdfGrafik'));
  const origText = btn ? btn.innerHTML : '';
  if (btn) { btn.innerHTML = '⏳ Membuat PDF...'; btn.disabled = true; }

  try {
    const { jsPDF } = window.jspdf;

    // ── Buat container clone di luar layar ──
    const wrapper = document.createElement('div');
    wrapper.style.cssText = [
      'position:fixed',
      'left:-9999px',
      'top:0',
      'width:960px',
      'min-height:100px',
      'padding:24px',
      'box-sizing:border-box',
      'font-family:DM Sans,sans-serif',
      'font-size:14px',
      'line-height:1.6',
      // warna background dan teks langsung inline
      'background-color:#0a0f1e',
      'color:#e8e6e0',
      'z-index:-9999',
    ].join(';');

    // Inject semua CSS var ke wrapper
    Object.entries(CSS_VARS).forEach(([k, v]) => wrapper.style.setProperty(k, v));

    // Clone konten hasil
    const clone = resultEl.cloneNode(true);
    clone.style.cssText = 'background:transparent;color:#e8e6e0;';

    // Inject CSS vars ke semua elemen dalam clone
    injectCSSVars(clone);

    // Patch warna inline untuk semua elemen yang pakai CSS var
    patchColors(clone);

    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    // Tunggu render
    await new Promise(r => setTimeout(r, 120));

    // ── Screenshot ──
    const canvas = await html2canvas(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#0a0f1e',
      logging: false,
      width: 960,
      windowWidth: 960,
    });

    document.body.removeChild(wrapper);

    const imgW = canvas.width;
    const imgH = canvas.height;

    if (imgH === 0) {
      alert('Konten tidak terdeteksi. Coba selesaikan perhitungan ulang lalu unduh kembali.');
      return;
    }

    // ── Setup PDF A4 ──
    const pdfW = 210, pdfH = 297;
    const margin = 12, headerH = 26;
    const contentW = pdfW - margin * 2;
    const contentH = pdfH - headerH - margin * 2;

    const scaledImgH = (imgH / imgW) * contentW;
    const totalPages = Math.max(1, Math.ceil(scaledImgH / contentH));

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    for (let page = 0; page < totalPages; page++) {
      if (page > 0) pdf.addPage();

      // Header
      _drawHeader(pdf, method, subtitle, page + 1, totalPages, pdfW, margin, headerH);

      // Crop bagian halaman ini dari canvas
      const pxPerMm = imgW / contentW;
      const srcY = Math.floor(page * contentH * pxPerMm);
      const srcH = Math.min(Math.ceil(contentH * pxPerMm), imgH - srcY);

      if (srcH <= 0) continue;

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width  = imgW;
      pageCanvas.height = srcH;
      const pCtx = pageCanvas.getContext('2d');
      pCtx.fillStyle = '#0a0f1e';
      pCtx.fillRect(0, 0, imgW, srcH);
      pCtx.drawImage(canvas, 0, srcY, imgW, srcH, 0, 0, imgW, srcH);

      const pageImg  = pageCanvas.toDataURL('image/png');
      const renderH  = (srcH / pxPerMm);

      pdf.addImage(pageImg, 'PNG', margin, headerH + margin, contentW, Math.min(renderH, contentH));

      // Footer
      _drawFooter(pdf, page + 1, totalPages, pdfW, pdfH, margin);
    }

    pdf.save(`${filename}_${_dateTag()}.pdf`);

  } catch (err) {
    console.error('PDF Export Error:', err);
    alert('Gagal membuat PDF.\nError: ' + err.message);
  } finally {
    // Bersihkan wrapper jika masih ada
    const stray = document.body.querySelector('[style*="-9999px"]');
    if (stray) document.body.removeChild(stray);
    if (btn) { btn.innerHTML = origText; btn.disabled = false; }
  }
}

// ─────────────────────────────────────────────────────────────
// PATCH COLORS — ubah computed style ke inline style
// supaya html2canvas bisa membaca warna
// ─────────────────────────────────────────────────────────────
function patchColors(root) {
  // Map class → warna inline yang kita tahu
  const classColors = {
    'step-block':      { background: '#111827', border: '1px solid rgba(201,168,76,0.2)' },
    'sub-block':       { background: '#1a2235', border: '1px solid rgba(201,168,76,0.12)' },
    'math-box':        { background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(201,168,76,0.1)' },
    'result-summary':  { background: 'linear-gradient(135deg,rgba(201,168,76,0.14),rgba(201,168,76,0.04))', border: '1px solid rgba(201,168,76,0.35)' },
    'res-var':         { background: '#111827', border: '1px solid rgba(201,168,76,0.2)' },
    'step-header':     { color: '#c9a84c', borderBottom: '1px solid rgba(201,168,76,0.2)' },
    'sub-header':      { color: '#e8e6e0', borderBottom: '1px solid rgba(201,168,76,0.1)' },
    'sub-badge':       { background: 'linear-gradient(135deg,#c9a84c,#e8c97a)', color: '#0a0f1e' },
    'res-title':       { color: '#c9a84c' },
    'res-z':           { color: '#e8e6e0' },
    's-explain':       { color: '#7a8499' },
    'mb-goal':         { color: '#e8c97a' },
    'mb-label':        { color: '#c9a84c' },
    'mb-con':          { color: '#e8e6e0' },
    'mb-note':         { color: '#7a8499' },
    'con-num':         { color: '#c9a84c' },
    'ineq':            { color: '#e8c97a' },
    'rhs':             { color: '#e8e6e0' },
    'verify-ok':       { color: '#4ade80' },
    'slk-add':         { color: '#4ade80' },
    'slk-sub':         { color: '#fb923c' },
    'hvar':            { background: 'rgba(201,168,76,0.2)', color: '#c9a84c' },
    'optimal-note':    { color: '#4ade80', background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)' },
    'not-optimal-note':{ color: '#fb923c', background: 'rgba(251,146,60,0.08)', border: '1px solid rgba(251,146,60,0.2)' },
    'no-sol':          { color: '#f87171', background: 'rgba(220,53,69,0.1)', border: '1px solid rgba(220,53,69,0.2)' },
    'tableau-note':    { color: '#7a8499' },
    'basis-cell':      { color: '#e8c97a', background: 'rgba(201,168,76,0.06)' },
    'pivot-cell':      { background: 'rgba(201,168,76,0.4)', color: '#0a0f1e' },
    'piv-col':         { background: 'rgba(201,168,76,0.08)' },
    'piv-row':         { background: 'rgba(201,168,76,0.05)' },
    'zcell':           { background: '#1a2235', border: '1px solid rgba(201,168,76,0.15)' },
    'zcell-pivot':     { background: 'rgba(201,168,76,0.25)', border: '1px solid #c9a84c' },
    'zcell-var':       { color: '#7a8499' },
    'zcell-val':       { color: '#e8e6e0' },
    'min-tag':         { color: '#c9a84c' },
    'op-section-title':{ color: '#e8c97a' },
    'tr-before':       {},
    'tr-after':        {},
    'history-item-z':  { color: '#c9a84c' },
  };

  // Terapkan ke semua elemen
  root.querySelectorAll('*').forEach(el => {
    el.classList.forEach(cls => {
      const styles = classColors[cls];
      if (styles) Object.assign(el.style, styles);
    });

    // Tabel khusus
    if (el.tagName === 'TABLE') {
      el.style.borderCollapse = 'collapse';
      el.style.width = '100%';
    }
    if (el.tagName === 'TH') {
      el.style.background = el.style.background || '#1a2235';
      el.style.color = el.style.color || '#c9a84c';
      el.style.padding = '8px 12px';
      el.style.border = '1px solid rgba(201,168,76,0.15)';
      el.style.textAlign = 'center';
    }
    if (el.tagName === 'TD') {
      el.style.padding = el.style.padding || '7px 12px';
      el.style.border = el.style.border || '1px solid rgba(201,168,76,0.1)';
      el.style.textAlign = 'center';
      el.style.color = el.style.color || '#e8e6e0';
    }

    // Row colors untuk rowop-table
    if (el.classList.contains('tr-before')) {
      el.querySelectorAll('td').forEach(td => { td.style.color = '#7a8499'; td.style.background = 'rgba(0,0,0,0.15)'; });
    }
    if (el.classList.contains('tr-op')) {
      el.querySelectorAll('td').forEach(td => { td.style.color = '#fb923c'; td.style.background = 'rgba(251,146,60,0.06)'; td.style.fontSize = '11px'; });
    }
    if (el.classList.contains('tr-after')) {
      el.querySelectorAll('td').forEach(td => { td.style.color = '#4ade80'; td.style.fontWeight = '600'; td.style.background = 'rgba(74,222,128,0.06)'; });
    }
    if (el.classList.contains('tr-win')) {
      el.querySelectorAll('td').forEach(td => { td.style.background = 'rgba(201,168,76,0.12)'; td.style.color = '#e8e6e0'; });
    }
    if (el.classList.contains('obj-row')) {
      el.querySelectorAll('td').forEach(td => { td.style.background = 'rgba(201,168,76,0.06)'; td.style.color = '#e8c97a'; });
    }
  });
}

// ─────────────────────────────────────────────────────────────
// HEADER & FOOTER PDF
// ─────────────────────────────────────────────────────────────
function _drawHeader(pdf, method, subtitle, page, total, pdfW, margin, headerH) {
  pdf.setFillColor(10, 15, 30);
  pdf.rect(0, 0, pdfW, headerH, 'F');
  pdf.setDrawColor(201, 168, 76);
  pdf.setLineWidth(0.4);
  pdf.line(0, headerH, pdfW, headerH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(201, 168, 76);
  pdf.text('TRO', margin, 9);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(200, 196, 188);
  pdf.text(`Metode ${method}${subtitle ? ' — ' + subtitle : ''}`, margin + 13, 9);

  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 110, 130);
  const dateStr = new Date().toLocaleString('id-ID', { day:'2-digit', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit' });
  pdf.text(dateStr, pdfW - margin, 9, { align:'right' });
  pdf.text(`Halaman ${page} / ${total}`, pdfW - margin, 17, { align:'right' });
  pdf.text('Teknik Riset Operasi — Platform Komputasi', margin, 21);
}

function _drawFooter(pdf, page, total, pdfW, pdfH, margin) {
  pdf.setDrawColor(201, 168, 76);
  pdf.setLineWidth(0.25);
  pdf.line(margin, pdfH - 9, pdfW - margin, pdfH - 9);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 110, 130);
  pdf.text('Platform TRO — Teknik Riset Operasi', margin, pdfH - 5);
  pdf.text(`Halaman ${page} dari ${total}`, pdfW - margin, pdfH - 5, { align:'right' });
}

// ─────────────────────────────────────────────────────────────
// HELPER
// ─────────────────────────────────────────────────────────────
function _dateTag() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}_${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}`;
}

// ─────────────────────────────────────────────────────────────
// SHORTCUT per metode — dipanggil dari tombol HTML atau history
// ─────────────────────────────────────────────────────────────
function exportSimplexPDF() {
  const isMin = typeof simplexState !== 'undefined' && simplexState.objective === 'min';
  exportToPDF('simplexResult', 'Simplex', isMin ? 'Minimasi' : 'Maksimasi', 'TRO_Simplex');
}

function exportPersamaanPDF() {
  const method = typeof pState !== 'undefined'
    ? (pState.method === 'gauss' ? 'Eliminasi Gauss' : 'Gauss-Jordan')
    : 'Persamaan';
  exportToPDF('persamaanResult', 'Persamaan', method, 'TRO_Persamaan');
}

function exportGrafikPDF() {
  const isMin = typeof gState !== 'undefined' && gState.objective === 'min';
  exportToPDF('grafikResult', 'Grafik', isMin ? 'Minimasi' : 'Maksimasi', 'TRO_Grafik');
}