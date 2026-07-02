// ==================== Global State ====================
let charts = {};
let currentStartDate = '';
let currentEndDate = '';
let uploadedRawRows = null; // rows from uploaded file; null means use DEFAULT_RAW_ROWS

// ==================== Helpers ====================
function formatNum(n) { return n.toLocaleString('zh-CN'); }
function formatPct(p) { return p.toFixed(1) + '%'; }

function renderTable(id, headers, rows, options = {}) {
  const container = document.getElementById(id);
  if (!container) return;
  let html = '<table><thead><tr>';
  headers.forEach(h => html += `<th>${h}</th>`);
  html += '</tr></thead><tbody>';
  rows.forEach(row => {
    html += '<tr>';
    row.forEach((cell, i) => {
      const align = (options.numCols || []).includes(i) ? 'class="num"' : '';
      html += `<td ${align}>${cell}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  container.innerHTML = html;
}

function destroyChart(key) {
  if (charts[key]) { charts[key].destroy(); charts[key] = null; }
}

const CHART_COLORS = [
  '#4b6b8a', '#5a8a7a', '#b8944a', '#a8686a', '#5b5f8a',
  '#6b8a5a', '#5a6e7c', '#7a5a7e', '#b8a07a', '#a06a4a',
  '#5a8a68', '#6e6a62', '#5a7a92', '#7a7a52', '#8a6a7a',
  '#8a6e5a', '#4a728a', '#9a7a4a'
];

function createPieChart(ctx, labels, data, title) {
  return new Chart(ctx, {
    type: 'pie',
    data: {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: CHART_COLORS,
        borderColor: '#ffffff',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        title: { display: true, text: title, color: '#444444', font: { size: 13, weight: '600', family: "'Space Grotesk', sans-serif" }, padding: { bottom: 16 } },
        legend: { position: 'right', labels: { color: '#555555', boxWidth: 10, padding: 12, font: { size: 11 } } },
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.96)',
          titleColor: '#111111',
          bodyColor: '#444444',
          borderColor: 'rgba(0,0,0,0.1)',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 12,
          callbacks: {
            label: function(context) {
              const sum = context.dataset.data.reduce((a,b)=>a+b,0);
              const pct = (context.parsed / sum * 100).toFixed(1);
              return ` ${context.label}: ${formatNum(context.parsed)} (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

function createBarChart(ctx, labels, data, title) {
  return new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: '数量',
        data: data,
        backgroundColor: '#4b6b8a',
        borderRadius: 6,
        borderSkipped: false,
        hoverBackgroundColor: '#3a5670'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        title: { display: true, text: title, color: '#444444', font: { size: 13, weight: '600', family: "'Space Grotesk', sans-serif" }, padding: { bottom: 16 } },
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.96)',
          titleColor: '#111111',
          bodyColor: '#444444',
          borderColor: 'rgba(0,0,0,0.1)',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 12
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(0,0,0,0.06)' },
          ticks: { color: '#888888', font: { size: 11 } }
        },
        x: {
          grid: { display: false },
          ticks: { color: '#888888', font: { size: 10 }, maxRotation: 45 }
        }
      }
    }
  });
}

// ==================== Date Parsing & Filtering ====================
function parseDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  let d = new Date(s);
  if (!isNaN(d.getTime())) return d;
  d = new Date(s + ':00');
  if (!isNaN(d.getTime())) return d;
  return null;
}

function getDatePart(dt) {
  // Return a comparable integer YYYYMMDD for date-only comparison
  if (!dt) return null;
  return dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate();
}

function getRawRows() {
  return uploadedRawRows || (typeof DEFAULT_RAW_ROWS !== 'undefined' ? DEFAULT_RAW_ROWS : []);
}

function filterRowsByDateRange(rows, startStr, endStr) {
  if (!startStr && !endStr) return rows;
  const startDate = startStr ? new Date(startStr + 'T00:00:00') : null;
  const endDate = endStr ? new Date(endStr + 'T23:59:59') : null;
  if ((startDate && isNaN(startDate.getTime())) || (endDate && isNaN(endDate.getTime()))) return rows;
  const startPart = startDate ? getDatePart(startDate) : null;
  const endPart = endDate ? getDatePart(endDate) : null;

  return rows.filter(r => {
    const dt = parseDate(r['创建时间']);
    if (!dt) return false;
    const part = getDatePart(dt);
    if (startPart !== null && part < startPart) return false;
    if (endPart !== null && part > endPart) return false;
    return true;
  });
}

function getDateBounds(rows) {
  let minDt = null, maxDt = null;
  rows.forEach(r => {
    const dt = parseDate(r['创建时间']);
    if (dt) {
      if (!minDt || dt < minDt) minDt = dt;
      if (!maxDt || dt > maxDt) maxDt = dt;
    }
  });
  return { minDt, maxDt };
}

function formatDateLocal(dt) {
  if (!dt) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ==================== Data Computation ====================
function normalizeSource(src) {
  if (!src) return '其他';
  const s = String(src).trim();
  if (s.includes('社媒WhatsApp/FB/Ins') || (s.includes('其他') && s.includes('社媒') && s.includes('WhatsAp'))) return '社媒WhatsApp/FB/Ins/公众号/抖音/视频号/其他';
  if (s === '社媒_FB_INS_AN') return '社媒_FB_INS_AN';
  if (s === '网站_Dicolor') return '网站_Dicolor';
  if (s === '网站_tawk.to') return '网站_tawk.to';
  if (s === '网站_SkyFlex') return '网站_SkyFlex';
  if (s === '社媒_SkyFlex') return '社媒_SkyFlex';
  if (s.includes('网站询盘') || (s.includes('其他') && s.includes('网站询盘'))) return '网站询盘(info/留言/客服)';
  if (s.includes('Info')) return 'Info 官方邮箱';
  if (s === '新DGP合作') return '新DGP合作';
  if (s === '展会客户') return '展会客户';
  if (s === 'Newsletter') return 'Newsletter';
  if (s.includes('电话询盘')) return '电话询盘(国际/国内)';
  if (s === '自主开发') return '自主开发';
  if (s === '付费社媒') return '付费社媒';
  if (s.includes('英文官网')) return '网站_英文官网';
  if (s === '专业精工') return '专业精工';
  return s;
}

function computeDashboard(rawRows) {
  const total = rawRows.length;
  if (total === 0) {
    return {
      total: 0, status: {}, sources: [], projects: {}, rating: [], abStats: { total: 0, ratedTotal: 0, totalPct: 0, ratedPct: 0 }, pools: []
    };
  }

  const status = {};
  const sourceMap = {};
  const ratingMap = {};
  const poolMap = {};

  rawRows.forEach(r => {
    status[r['状态'] || '未知'] = (status[r['状态'] || '未知'] || 0) + 1;
    sourceMap[normalizeSource(r['询盘来源（必填）'])] = (sourceMap[normalizeSource(r['询盘来源（必填）'])] || 0) + 1;

    const val = r['线索评级'] ? String(r['线索评级']).trim() : '';
    const key = (val === '' || val === '--') ? '未评级/空' : val;
    ratingMap[key] = (ratingMap[key] || 0) + 1;

    const val2 = r['线索池'] ? String(r['线索池']).trim() : '';
    const key2 = val2 === '' ? '未分配' : val2;
    poolMap[key2] = (poolMap[key2] || 0) + 1;
  });

  const sources = Object.entries(sourceMap)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, pct: count / total * 100 }));

  const dicolorItems = [
    { name: '社媒WhatsApp/FB/Ins/公众号/抖音/视频号/其他', count: sourceMap['社媒WhatsApp/FB/Ins/公众号/抖音/视频号/其他'] || 0 },
    { name: '社媒_FB_INS_AN', count: sourceMap['社媒_FB_INS_AN'] || 0 },
    { name: '网站_tawk.to', count: sourceMap['网站_tawk.to'] || 0 },
    { name: '网站_Dicolor', count: sourceMap['网站_Dicolor'] || 0 }
  ];
  const dicolorTotal = dicolorItems.reduce((a, b) => a + b.count, 0);
  const skyflexItems = [
    { name: '网站_SkyFlex', count: sourceMap['网站_SkyFlex'] || 0 },
    { name: '社媒_SkyFlex', count: sourceMap['社媒_SkyFlex'] || 0 }
  ];
  const skyflexTotal = skyflexItems.reduce((a, b) => a + b.count, 0);
  const dgpTotal = sourceMap['新DGP合作'] || 0;
  const proSeikoTotal = sourceMap['专业精工'] || 0;

  const projects = {
    Dicolor: { total: dicolorTotal, pct: dicolorTotal / total * 100, items: dicolorItems },
    Skyflex: { total: skyflexTotal, pct: skyflexTotal / total * 100, items: skyflexItems },
    DGP: { total: dgpTotal, pct: dgpTotal / total * 100, items: [{ name: '新DGP合作', count: dgpTotal }] },
    专业精工: { total: proSeikoTotal, pct: proSeikoTotal / total * 100, items: [{ name: '专业精工', count: proSeikoTotal }] }
  };

  const rating = Object.entries(ratingMap)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, pct: count / total * 100 }));

  const aCount = ratingMap['A级：明确项目需求'] || 0;
  const bCount = ratingMap['B级：有需求，需求不明确'] || 0;
  const abTotal = aCount + bCount;
  const ratedTotal = total - (ratingMap['未评级/空'] || 0);
  const abStats = {
    total: abTotal,
    ratedTotal: ratedTotal,
    totalPct: abTotal / total * 100,
    ratedPct: ratedTotal > 0 ? abTotal / ratedTotal * 100 : 0
  };

  const pools = Object.entries(poolMap)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, pct: count / total * 100 }));

  return { total, status, sources, projects, rating, abStats, pools };
}

function getCurrentData() {
  const rawRows = getRawRows();
  const filtered = filterRowsByDateRange(rawRows, currentStartDate, currentEndDate);
  return computeDashboard(filtered);
}

// ==================== Render Dashboard ====================
function renderDashboard(data) {
  if (!data) return;
  // Summary cards
  document.getElementById('sum-total').textContent = formatNum(data.total);
  document.getElementById('sum-converted').textContent = formatNum(data.status['已转换'] || 0);
  const a = data.rating.find(r => r.name.includes('A级'));
  const b = data.rating.find(r => r.name.includes('B级'));
  document.getElementById('sum-a').textContent = formatNum(a ? a.count : 0);
  document.getElementById('sum-b').textContent = formatNum(b ? b.count : 0);
  document.getElementById('sum-ab').textContent = data.abStats.ratedPct.toFixed(1) + '%';
  document.getElementById('sum-pools').textContent = data.pools.filter(p => p.name !== '未分配').length;

  // 1. Source analysis table
  renderTable('source-table', ['询盘来源', '数量', '占比', '可视化'],
    data.sources.map((s, i) => {
      const bar = `<span class="pct-bar" style="width:${s.pct}%;background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>${formatPct(s.pct)}`;
      return [s.name, formatNum(s.count), formatPct(s.pct), bar];
    }), { numCols: [1, 2] });

  // Source pie chart
  destroyChart('sourcePie');
  charts.sourcePie = createPieChart(
    document.getElementById('sourcePieChart').getContext('2d'),
    data.sources.map(s => s.name),
    data.sources.map(s => s.count),
    '询盘来源占比'
  );

  // 2. Project breakdown
  const pb = document.getElementById('project-breakdown');
  let html = '<div class="project-grid">';
  for (const [project, info] of Object.entries(data.projects)) {
    const itemsHtml = info.items.map(item => {
      const pct = data.total > 0 ? (item.count / data.total * 100).toFixed(1) : '0.0';
      return `<tr><td>${item.name}</td><td class="num">${formatNum(item.count)}</td><td class="num">${pct}%</td></tr>`;
    }).join('');
    html += `
      <div class="project-group">
        <h3>${project}项目 <span class="project-total">${formatNum(info.total)} (${formatPct(info.pct)})</span></h3>
        <div class="project-value">${formatNum(info.total)}</div>
        <div class="table-wrap"><table><thead><tr><th>来源</th><th class="num">数量</th><th class="num">总占比</th></tr></thead><tbody>${itemsHtml}</tbody></table></div>
      </div>`;
  }
  html += '</div>';
  html += `<div class="data-note">* 专业精工项目：当前数据源中未匹配到相关询盘来源记录。</div>`;
  pb.innerHTML = html;

  // 3. Rating analysis
  const rh = document.getElementById('rating-highlight');
  rh.innerHTML = `
    <div class="highlight-grid">
      <div class="highlight-box">
        <span class="big-num">${data.abStats.ratedPct.toFixed(1)}%</span>
        <span class="big-label">AB类占已评级线索比例<br><span>排除未评级/空</span></span>
      </div>
      <div class="highlight-box">
        <span class="big-num">${formatNum(data.abStats.total)}</span>
        <span class="big-label">AB类线索总数</span>
      </div>
      <div class="highlight-box">
        <span class="big-num">${data.abStats.totalPct.toFixed(1)}%</span>
        <span class="big-label">AB类占全部线索比例</span>
      </div>
    </div>
  `;
  renderTable('rating-table', ['线索评级', '数量', '占比'],
    data.rating.map(r => [r.name, formatNum(r.count), formatPct(r.pct)]),
    { numCols: [1, 2] }
  );
  destroyChart('ratingBar');
  charts.ratingBar = createBarChart(
    document.getElementById('ratingBarChart').getContext('2d'),
    data.rating.map(r => r.name),
    data.rating.map(r => r.count),
    '线索评级分布'
  );

  // 4. Pool analysis
  renderTable('pool-table', ['线索池', '数量', '占比'],
    data.pools.map(p => [p.name, formatNum(p.count), formatPct(p.pct)]),
    { numCols: [1, 2] }
  );
  destroyChart('poolPie');
  charts.poolPie = createPieChart(
    document.getElementById('poolPieChart').getContext('2d'),
    data.pools.map(p => p.name),
    data.pools.map(p => p.count),
    '线索池区域归属占比'
  );
}

// ==================== Date Range Filtering ====================
function updateDateInputs() {
  document.getElementById('date-start').value = currentStartDate;
  document.getElementById('date-end').value = currentEndDate;
}

function onDateChange() {
  // Just update internal state; user still needs to click apply
  currentStartDate = document.getElementById('date-start').value;
  currentEndDate = document.getElementById('date-end').value;
}

function applyDateRange() {
  currentStartDate = document.getElementById('date-start').value;
  currentEndDate = document.getElementById('date-end').value;
  if (currentStartDate && currentEndDate && currentStartDate > currentEndDate) {
    showToast('开始日期不能晚于结束日期', 'error');
    return;
  }
  const data = getCurrentData();
  renderDashboard(data);
  const label = buildRangeLabel();
  showToast(`已按时间筛选：${label}，共 ${formatNum(data.total)} 条`, 'success');
}

function resetDateRange() {
  currentStartDate = '';
  currentEndDate = '';
  updateDateInputs();
  const data = getCurrentData();
  renderDashboard(data);
  showToast('已重置为全部时间范围', 'success');
}

function buildRangeLabel() {
  if (!currentStartDate && !currentEndDate) return '全部';
  const start = currentStartDate || '最早';
  const end = currentEndDate || '最晚';
  return `${start} 至 ${end}`;
}

// ==================== File Upload ====================
function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    showToast('错误：XLSX 解析库未加载，请刷新页面后重试', 'error');
    return;
  }
  document.getElementById('current-file').textContent = file.name;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      if (jsonData.length === 0) throw new Error('Excel文件为空');
      const first = jsonData[0];
      const keys = Object.keys(first);
      console.log('[CRM Upload] 文件列名:', keys);
      // 支持多种可能的列名（模糊匹配）
      const hasSource = keys.some(k => k.includes('询盘来源') || k.includes('来源'));
      const hasRating = keys.some(k => k.includes('线索评级') || k.includes('评级'));
      const hasPool   = keys.some(k => k.includes('线索池') || k.includes('池'));
      if (!hasSource && !hasRating && !hasPool) {
        throw new Error('未识别到CRM线索字段。\n\n文件实际列名：\n' + keys.join('、') + '\n\n请确保文件包含「询盘来源」「线索评级」或「线索池」等相关列。');
      }
      // 列名映射：将实际列名映射到代码使用的标准名
      const mapped = jsonData.map(row => {
        const r = {};
        keys.forEach(k => {
          if (k === '询盘来源（必填）' || k.includes('询盘来源')) r['询盘来源（必填）'] = row[k];
          else if (k === '线索评级' || k.includes('线索评级')) r['线索评级'] = row[k];
          else if (k === '线索池' || k.includes('线索池')) r['线索池'] = row[k];
          // 精确匹配"状态"，排除"生命状态"等干扰
          else if (k === '状态') r['状态'] = row[k];
          // 精确匹配创建时间
          else if (k === '创建时间') r['创建时间'] = row[k];
          else r[k] = row[k];
        });
        return r;
      });
      console.log('[CRM Upload] 映射后样例:', mapped[0]);
      console.log('[CRM Upload] 共解析', mapped.length, '行');
      uploadedRawRows = mapped;
      const dataComputed = getCurrentData();
      renderDashboard(dataComputed);
      showToast('上传成功：共 ' + formatNum(dataComputed.total) + ' 条线索，已刷新仪表盘', 'success');
    } catch (err) {
      console.error('[CRM Upload] 解析失败:', err);
      showToast('解析失败：' + err.message, 'error');
    }
  };
  reader.onerror = () => showToast('读取文件失败', 'error');
  reader.readAsArrayBuffer(file);
}

function showToast(msg, type) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateX(120%)';
    t.style.transition = 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
    setTimeout(() => t.remove(), 400);
  }, 3000);
}

// ==================== Init ====================
document.addEventListener('DOMContentLoaded', () => {
  // 绑定上传事件
  const fileInput = document.getElementById('file-input');
  if (fileInput) fileInput.addEventListener('change', handleFileUpload);

  const rawRows = getRawRows();
  const bounds = getDateBounds(rawRows);
  if (bounds.minDt && bounds.maxDt) {
    // Default to all data: leave inputs empty
    currentStartDate = '';
    currentEndDate = '';
  }
  updateDateInputs();
  const data = getCurrentData();
  if (data) renderDashboard(data);
});
