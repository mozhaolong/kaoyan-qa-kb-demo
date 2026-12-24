/* ============================================================
   考研数学问答知识库 · 静态演示站脚本
   - 纯原生 JS，无构建步骤、无外部网络依赖
   - 读取 assets/qa-data.js 中的真实回答快照
   - 本地 KaTeX 渲染 LaTeX 公式（vendor/katex）
   ============================================================ */
(function () {
  'use strict';

  var DATA = window.QA_DEMO_DATA;
  if (!DATA || !Array.isArray(DATA.items) || !DATA.items.length) {
    document.body.insertAdjacentHTML('afterbegin', '<div class="noscript">未找到演示数据 assets/qa-data.js，请运行 scripts/build_static_demo.py 生成。</div>');
    return;
  }

  var INTENT_LABELS = {
    method_compare: '多机构方法对比',
    exam_chronicle: '历年真题编年',
    concept_explain: '概念解析',
    problem_solve: '题目求解',
    out_of_scope: '越界拒答'
  };

  var state = {
    activeId: null,
    activeItem: null,
    activeTab: 'sources',
    replayTimers: []
  };

  var els = {
    statStrip: document.getElementById('stat-strip'),
    questionList: document.getElementById('question-list'),
    stage: document.getElementById('stage'),
    eyebrow: document.getElementById('stage-eyebrow'),
    question: document.getElementById('stage-question'),
    meta: document.getElementById('stage-meta'),
    process: document.getElementById('process'),
    answerBody: document.getElementById('answer-body'),
    sheetSub: document.getElementById('sheet-sub'),
    replayBtn: document.getElementById('replay-btn'),
    copyBtn: document.getElementById('copy-btn'),
    thinkingToggle: document.getElementById('thinking-toggle'),
    thinkingBody: document.getElementById('thinking-body'),
    thinkingMeta: document.getElementById('thinking-meta'),
    thinkingContent: document.getElementById('thinking-content'),
    verifyCard: document.getElementById('verify-card'),
    evidencePanel: document.getElementById('evidence-panel'),
    evidence: document.getElementById('evidence'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('.evidence-tab')),
    toast: document.getElementById('toast')
  };

  /* ---------------- 基础工具 ---------------- */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(value) {
    var n = Number(value);
    if (!isFinite(n)) return String(value == null ? '' : value);
    return n.toLocaleString('zh-CN');
  }

  function formatMs(ms) {
    var n = Number(ms);
    if (!isFinite(n)) return '—';
    if (n >= 1000) return (n / 1000).toFixed(1) + ' s';
    if (n >= 10) return Math.round(n) + ' ms';
    if (n >= 0.1) return n.toFixed(1) + ' ms';
    return n.toFixed(2) + ' ms';
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-show');
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () {
      els.toast.classList.remove('is-show');
    }, 2400);
  }

  /* ---------------- Markdown + 数学公式渲染 ---------------- */
  function renderMathIn(container) {
    var nodes = container.querySelectorAll('[data-tex]');
    Array.prototype.forEach.call(nodes, function (el) {
      var tex = el.getAttribute('data-tex') || '';
      var displayMode = el.getAttribute('data-display') === 'true';
      var fallback = el.textContent || tex;
      if (window.katex && typeof window.katex.render === 'function') {
        try {
          window.katex.render(tex, el, {
            displayMode: displayMode,
            throwOnError: true,
            strict: 'ignore',
            trust: false
          });
          return;
        } catch (err) {
          el.textContent = fallback;
        }
      }
      el.classList.add('math-fallback');
    });
  }

  function renderMarkdown(markdown) {
    var math = [];
    var src = String(markdown || '').replace(/\r\n?/g, '\n');

    function tokenFor(idx) {
      return '\uE000M' + idx + '\uE001';
    }

    function protectMath(regex, display) {
      src = src.replace(regex, function (match, tex) {
        var idx = math.length;
        math.push({ tex: tex, display: display });
        return tokenFor(idx);
      });
    }

    // 1) 先保护展示公式与行内公式，避免其中的 | * _ \ 等被 Markdown 解析
    protectMath(/\$\$([\s\S]+?)\$\$/g, true);
    protectMath(/\\\[([\s\S]+?)\\\]/g, true);
    protectMath(/(?<!\\)\$(?!\$)((?:\\[\s\S]|[^$\\\n])+?)(?<!\\)\$/g, false);
    protectMath(/\\\(([\s\S]+?)\\\)/g, false);

    function mathHtml(idx) {
      var item = math[idx];
      if (!item) return '';
      var fallback = (item.display ? '$$' : '$') + item.tex + (item.display ? '$$' : '$');
      var cls = item.display ? 'math-display' : 'math-inline';
      return '<span class="' + cls + '" data-tex="' + escapeHtml(item.tex) + '" data-display="' + (item.display ? 'true' : 'false') + '">' + escapeHtml(fallback) + '</span>';
    }

    function renderInline(text) {
      var codeSpans = [];
      var citations = [];
      var s = String(text == null ? '' : text);

      // 引文（兼容回答中反引号包裹的 [来源：...] 标注）
      s = s.replace(/`?(\[来源：[^\]]+\])`?/g, function (match, cite) {
        var idx = citations.length;
        citations.push(cite);
        return '\uE000C' + idx + '\uE001';
      });

      // 行内代码
      s = s.replace(/`([^`]+)`/g, function (match, code) {
        var idx = codeSpans.length;
        codeSpans.push(code);
        return '\uE000K' + idx + '\uE001';
      });

      s = escapeHtml(s);
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

      s = s.replace(/\uE000C(\d+)\uE001/g, function (match, idx) {
        var cite = citations[Number(idx)] || '';
        return '<button type="button" class="cite-chip" title="' + escapeHtml(cite) + '" aria-label="定位引用出处：' + escapeHtml(cite) + '">' + escapeHtml(cite) + '</button>';
      });
      s = s.replace(/\uE000K(\d+)\uE001/g, function (match, idx) {
        return '<code>' + escapeHtml(codeSpans[Number(idx)] || '') + '</code>';
      });
      s = s.replace(/\uE000M(\d+)\uE001/g, function (match, idx) {
        return mathHtml(Number(idx));
      });
      return s;
    }

    function isTableSeparator(line) {
      var t = String(line || '').trim();
      if (t.indexOf('|') === -1) return false;
      return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(t);
    }

    function isTableStart(lines, i) {
      return i + 1 < lines.length && lines[i].indexOf('|') !== -1 && isTableSeparator(lines[i + 1]);
    }

    function splitTableRow(line) {
      var t = String(line || '').trim();
      if (t.charAt(0) === '|') t = t.slice(1);
      if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
      return t.split('|').map(function (cell) { return cell.trim(); });
    }

    var listItemRe = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

    function startsBlockAt(lines, i) {
      var line = lines[i];
      if (!line || !line.trim()) return true;
      var trimmed = line.trim();
      if (/^#{1,4}\s+/.test(trimmed)) return true;
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return true;
      if (/^>\s?/.test(trimmed)) return true;
      if (/^\uE000M\d+\uE001$/.test(trimmed)) return true;
      if (listItemRe.test(line)) return true;
      if (isTableStart(lines, i)) return true;
      return false;
    }

    function renderListItems(items, start, indent) {
      var type = items[start].type;
      var html = '<' + type + '>';
      var i = start;
      while (i < items.length && items[i].indent >= indent) {
        if (items[i].indent > indent) {
          var nested = renderListItems(items, i, items[i].indent);
          html = html.replace(/<\/li>$/, nested.html + '</li>');
          i = nested.next;
          continue;
        }
        if (items[i].type !== type) break;
        var inner = '<li>' + renderInline(items[i].text);
        i += 1;
        if (i < items.length && items[i].indent > indent) {
          var sub = renderListItems(items, i, items[i].indent);
          inner += sub.html;
          i = sub.next;
        }
        html += inner + '</li>';
      }
      html += '</' + type + '>';
      return { html: html, next: i };
    }

    var lines = src.split('\n');
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed) { i += 1; continue; }

      var mathOnly = trimmed.match(/^\uE000M(\d+)\uE001$/);
      if (mathOnly) {
        out.push(mathHtml(Number(mathOnly[1])));
        i += 1;
        continue;
      }

      var heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        var level = Math.min(heading[1].length, 4);
        out.push('<h' + level + '>' + renderInline(heading[2].trim()) + '</h' + level + '>');
        i += 1;
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        out.push('<hr class="answer-rule" />');
        i += 1;
        continue;
      }

      if (/^>\s?/.test(trimmed)) {
        var quoteParts = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          quoteParts.push(renderInline(lines[i].trim().replace(/^>\s?/, '')));
          i += 1;
        }
        out.push('<blockquote>' + quoteParts.join('<br />') + '</blockquote>');
        continue;
      }

      if (isTableStart(lines, i)) {
        var header = splitTableRow(lines[i]);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].indexOf('|') !== -1) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        // 兼容模型输出中「表头 N 列、数据行 N+1 列（末尾挂引文）」的情况，避免丢弃引文标记
        var colCount = header.length;
        rows.forEach(function (row) { if (row.length > colCount) colCount = row.length; });
        var theadCells = [];
        for (var hc = 0; hc < colCount; hc += 1) {
          var headerText = header[hc] || '';
          if (!headerText && rows.length) {
            var sample = rows[0][hc] || '';
            headerText = sample.indexOf('[来源：') !== -1 ? '出处' : '';
          }
          theadCells.push('<th>' + renderInline(headerText) + '</th>');
        }
        var thead = theadCells.join('');
        var tbody = rows.map(function (row) {
          var cells = [];
          for (var ci = 0; ci < colCount; ci += 1) {
            cells.push('<td>' + renderInline(row[ci] || '') + '</td>');
          }
          return '<tr>' + cells.join('') + '</tr>';
        }).join('');
        out.push('<div class="table-wrap"><table><thead><tr>' + thead + '</tr></thead><tbody>' + tbody + '</tbody></table></div>');
        continue;
      }

      if (listItemRe.test(line)) {
        var listItems = [];
        while (i < lines.length) {
          var lm = lines[i].match(listItemRe);
          if (!lm) {
            if (!lines[i].trim() && i + 1 < lines.length && listItemRe.test(lines[i + 1])) { i += 1; continue; }
            break;
          }
          var indent = lm[1].replace(/\t/g, '    ').length;
          listItems.push({
            indent: indent,
            type: /^\d+\.$/.test(lm[2]) ? 'ol' : 'ul',
            text: lm[3]
          });
          i += 1;
        }
        if (listItems.length) {
          var listResult = renderListItems(listItems, 0, listItems[0].indent);
          var listHtml = listResult.html;
          var cursor = listResult.next;
          while (cursor < listItems.length) {
            var nextResult = renderListItems(listItems, cursor, listItems[cursor].indent);
            if (nextResult.next <= cursor) break;
            listHtml += nextResult.html;
            cursor = nextResult.next;
          }
          out.push(listHtml);
        }
        continue;
      }

      var para = [line];
      i += 1;
      while (i < lines.length && !startsBlockAt(lines, i)) {
        para.push(lines[i]);
        i += 1;
      }
      out.push('<p>' + renderInline(para.join(' ')) + '</p>');
    }

    return out.join('\n');
  }

  /* ---------------- 页面区块渲染 ---------------- */
  function renderStats() {
    var stats = (DATA.meta && DATA.meta.stats) || {};
    var cells = [
      { value: stats.total_pdfs, label: '份数学 PDF' },
      { value: stats.total_pages, label: '页全量解析' },
      { value: stats.coverage_pct != null ? stats.coverage_pct : 100, label: '% 解析覆盖率', suffix: '%' },
      { value: stats.total_formulas, label: '处 LaTeX 公式' },
      { value: stats.total_rag_chunks, label: '条 RAG 切片' },
      { value: stats.wiki_pages, label: '篇专题 Wiki' }
    ];
    els.statStrip.innerHTML = cells.map(function (cell) {
      var suffix = cell.suffix ? '<small>' + escapeHtml(cell.suffix) + '</small>' : '';
      return '<div class="stat"><span class="stat__num">' + escapeHtml(formatNumber(cell.value)) + suffix + '</span><span class="stat__label">' + escapeHtml(cell.label) + '</span></div>';
    }).join('');
  }

  function renderQuestionList() {
    els.questionList.innerHTML = DATA.items.map(function (item, idx) {
      return (
        '<button class="qcard" type="button" data-qid="' + escapeHtml(item.id) + '" style="--i:' + idx + '" aria-pressed="false">' +
          '<span class="qcard__top"><span class="qcard__num">' + escapeHtml(item.number) + '</span><span class="qcard__tag">' + escapeHtml(item.tag) + '</span></span>' +
          '<span class="qcard__short">' + escapeHtml(item.short) + '</span>' +
          '<span class="qcard__text">' + escapeHtml(item.question) + '</span>' +
        '</button>'
      );
    }).join('');
  }

  function renderProcess(item) {
    var t = item.timings_ms || {};
    var v = item.verification || {};
    var total = v.total_citations != null ? v.total_citations : (v.citation_count || 0);
    var verified = v.verified_citations != null ? v.verified_citations : 0;
    var steps = [
      { k: '01 / 意图路由', v: (INTENT_LABELS[item.route && item.route.intent] || '数学问答') + ' · ' + formatMs(t.route_ms) },
      { k: '02 / Wiki 召回', v: item.wiki_hits.length + ' 篇 · ' + formatMs(t.wiki_ms) },
      { k: '03 / WeKnora 召回', v: item.rag_evidences.length + ' 条 · ' + formatMs(t.rag_ms) },
      { k: '04 / LLM 生成', v: formatMs(t.llm_ms) },
      { k: '05 / 引用校验', v: verified + '/' + total + ' 通过 · ' + formatMs(t.verify_ms) }
    ];
    els.process.innerHTML = steps.map(function (step, idx) {
      return (
        '<div class="process-step">' +
          '<div class="process-step__k"><span class="process-step__idx">' + String(idx + 1).padStart(2, '0') + '</span>' + escapeHtml(step.k.replace(/^0\d \/ /, '')) + '</div>' +
          '<div class="process-step__v">' + escapeHtml(step.v) + '</div>' +
          '<div class="process-step__bar"></div>' +
        '</div>'
      );
    }).join('');
  }

  function renderVerify(item) {
    var v = item.verification || {};
    var total = v.total_citations != null ? v.total_citations : (v.citation_count || 0);
    var verified = v.verified_citations != null ? v.verified_citations : 0;
    var fakeCount = (v.fake_citations || []).length;
    var passed = v.passed !== false && fakeCount === 0;
    var confidence = v.confidence || '—';
    var orgs = (v.cited_orgs || []).filter(function (org) { return org && org !== '卷别'; });
    var t = item.timings_ms || {};
    els.verifyCard.innerHTML = (
      '<div class="verify-head"><span>FOUR-LAYER VERIFY</span><span class="verify-badge' + (passed ? '' : ' is-warn') + '">' + (passed ? '校验通过' : '待复核') + '</span></div>' +
      '<div class="verify-score"><strong>' + escapeHtml(verified + '/' + total) + '</strong><span>引用真实 · confidence ' + escapeHtml(confidence) + '</span></div>' +
      '<div class="verify-grid">' +
        '<div class="verify-item"><span>LATEX BALANCE</span><strong>' + (v.latex_balanced ? '配平通过' : '需复核') + '</strong></div>' +
        '<div class="verify-item"><span>RULE SCORE</span><strong>' + escapeHtml(Number(v.rule_score != null ? v.rule_score : 0).toFixed(2)) + '</strong></div>' +
        '<div class="verify-item"><span>FAKE CITATIONS</span><strong>' + escapeHtml(fakeCount) + '</strong></div>' +
        '<div class="verify-item"><span>TOTAL LATENCY</span><strong>' + escapeHtml(formatMs(t.total_ms)) + '</strong></div>' +
      '</div>' +
      '<div class="verify-orgs">' + orgs.map(function (org) { return '<span class="org-tag">' + escapeHtml(org) + '</span>'; }).join('') + '</div>'
    );
  }

  function renderEvidence() {
    var item = state.activeItem;
    if (!item) return;
    var tab = state.activeTab;
    els.tabs.forEach(function (tabBtn) {
      var active = tabBtn.getAttribute('data-tab') === tab;
      tabBtn.classList.toggle('is-active', active);
      tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    var html = '';
    if (tab === 'sources') {
      var list = item.sources_summary || [];
      if (!list.length) {
        html = '<div class="source-item">本次回答没有内联引用出处。</div>';
      } else {
        html = list.map(function (source, idx) {
          return '<div class="source-item"><span class="source-num">' + String(idx + 1).padStart(2, '0') + '</span><span>' + escapeHtml(source) + '</span></div>';
        }).join('');
      }
    } else if (tab === 'wiki') {
      var hits = item.wiki_hits || [];
      if (!hits.length) {
        html = '<div class="source-item">本次回答未命中专题 Wiki。</div>';
      } else {
        html = hits.map(function (hit) {
          var meta = [hit.page_type, hit.slug, 'score ' + Number(hit.score || 0).toFixed(4)].filter(Boolean).join(' · ');
          return (
            '<div class="wiki-item">' +
              '<div class="wiki-item__title">' + escapeHtml(hit.title || '未命名专题') + '</div>' +
              '<div class="wiki-item__meta">' + escapeHtml(meta) + '</div>' +
              '<div class="wiki-item__excerpt">' + escapeHtml(hit.excerpt || '') + '</div>' +
            '</div>'
          );
        }).join('');
      }
    } else {
      var evidences = item.rag_evidences || [];
      if (!evidences.length) {
        html = '<div class="source-item">本次回答未命中 WeKnora 切片。</div>';
      } else {
        html = evidences.map(function (ev) {
          return (
            '<div class="rag-item">' +
              '<div class="rag-item__top">' +
                '<span class="rag-org">' + escapeHtml(ev.org || '未知机构') + '</span>' +
                '<span class="rag-page">P' + escapeHtml(ev.page_no || '—') + '</span>' +
                '<span class="rag-score">score ' + Number(ev.score || 0).toFixed(4) + '</span>' +
              '</div>' +
              '<div class="rag-material">' + escapeHtml(ev.material || '') + '</div>' +
              '<div class="rag-text">' + escapeHtml(ev.content || '') + '</div>' +
            '</div>'
          );
        }).join('');
      }
    }
    els.evidencePanel.innerHTML = html;
  }

  /* ---------------- 交互逻辑 ---------------- */
  function clearReplayTimers() {
    state.replayTimers.forEach(function (timer) { window.clearTimeout(timer); });
    state.replayTimers = [];
    if (els.answerBody) {
      els.answerBody.classList.remove('is-replaying');
      Array.prototype.forEach.call(els.answerBody.querySelectorAll('.reveal-item'), function (el) {
        el.classList.remove('reveal-item', 'is-shown');
      });
    }
    if (els.replayBtn) {
      els.replayBtn.disabled = false;
      els.replayBtn.textContent = '重播推演';
    }
  }

  function setThinking(open) {
    els.thinkingBody.hidden = !open;
    els.thinkingToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function setActiveTab(tab, flash) {
    state.activeTab = tab;
    renderEvidence();
    if (flash) {
      els.evidencePanel.classList.remove('is-flash');
      void els.evidencePanel.offsetWidth;
      els.evidencePanel.classList.add('is-flash');
    }
  }

  function renderMeta(item) {
    var v = item.verification || {};
    var total = v.total_citations != null ? v.total_citations : (v.citation_count || 0);
    var verified = v.verified_citations != null ? v.verified_citations : 0;
    var pills = [
      { cls: 'pill--accent', text: INTENT_LABELS[item.route && item.route.intent] || item.tag },
      { cls: 'pill', text: '回答 ' + formatNumber(item.answer_chars) + ' 字' },
      { cls: 'pill pill--ok', text: '引用 ' + verified + '/' + total + ' 校验通过' },
      { cls: 'pill', text: '生成 ' + formatMs((item.timings_ms || {}).llm_ms) },
      { cls: 'pill', text: '模型 ' + item.model }
    ];
    els.meta.innerHTML = pills.map(function (p) {
      return '<span class="' + p.cls + '">' + escapeHtml(p.text) + '</span>';
    }).join('');
  }

  function selectQuestion(id, options) {
    options = options || {};
    var item = null;
    for (var i = 0; i < DATA.items.length; i += 1) {
      if (DATA.items[i].id === id) { item = DATA.items[i]; break; }
    }
    if (!item) return;

    clearReplayTimers();
    state.activeId = item.id;
    state.activeItem = item;
    state.activeTab = 'sources';

    Array.prototype.forEach.call(els.questionList.querySelectorAll('.qcard'), function (card) {
      var active = card.getAttribute('data-qid') === item.id;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (options.updateHash !== false) {
      try {
        window.history.replaceState(null, '', '#' + item.id);
      } catch (err) {
        window.location.hash = item.id;
      }
    }

    els.eyebrow.textContent = 'QUESTION ' + item.number + ' · ' + item.tag;
    els.question.textContent = item.question;
    renderMeta(item);
    renderProcess(item);
    renderVerify(item);

    els.sheetSub.textContent = '· ' + item.number + ' · ' + formatNumber(item.answer_chars) + ' 字';
    els.thinkingMeta.textContent = formatNumber(item.thinking_chars) + ' 字 · 推演草稿留存';
    els.thinkingContent.textContent = item.thinking || '（本次快照未保存推演过程）';
    setThinking(false);

    els.answerBody.innerHTML = renderMarkdown(item.answer);
    renderMathIn(els.answerBody);
    renderEvidence();

    els.stage.classList.remove('is-entering');
    void els.stage.offsetWidth;
    els.stage.classList.add('is-entering');

    if (options.scroll) {
      els.stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function replayAnswer() {
    if (!state.activeItem) return;
    clearReplayTimers();
    var blocks = Array.prototype.slice.call(els.answerBody.children);
    if (!blocks.length) return;
    blocks.forEach(function (el) { el.classList.add('reveal-item'); });
    void els.answerBody.offsetWidth;
    els.answerBody.classList.add('is-replaying');
    els.replayBtn.disabled = true;
    els.replayBtn.textContent = '推演中…';

    var step = Math.max(28, Math.min(70, 1500 / blocks.length));
    blocks.forEach(function (el, idx) {
      var timer = window.setTimeout(function () {
        el.classList.add('is-shown');
      }, 100 + idx * step);
      state.replayTimers.push(timer);
    });
    var finish = window.setTimeout(function () {
      els.answerBody.classList.remove('is-replaying');
      blocks.forEach(function (el) { el.classList.remove('reveal-item', 'is-shown'); });
      els.replayBtn.disabled = false;
      els.replayBtn.textContent = '重播推演';
      state.replayTimers = [];
    }, 100 + blocks.length * step + 380);
    state.replayTimers.push(finish);
  }

  function copyAnswer() {
    if (!state.activeItem) return;
    var text = state.activeItem.answer || '';
    function fallbackCopy() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) { /* ignore */ }
      document.body.removeChild(ta);
      showToast('已复制回答 Markdown（' + text.length + ' 字）');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('已复制回答 Markdown（' + text.length + ' 字）');
      }, fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    els.questionList.addEventListener('click', function (ev) {
      var card = ev.target.closest('.qcard');
      if (!card) return;
      selectQuestion(card.getAttribute('data-qid'), {
        scroll: window.matchMedia('(max-width: 820px)').matches
      });
    });

    els.tabs.forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        setActiveTab(tabBtn.getAttribute('data-tab'), false);
      });
    });

    els.thinkingToggle.addEventListener('click', function () {
      setThinking(els.thinkingBody.hidden);
    });

    els.replayBtn.addEventListener('click', replayAnswer);
    els.copyBtn.addEventListener('click', copyAnswer);

    els.answerBody.addEventListener('click', function (ev) {
      var chip = ev.target.closest('.cite-chip');
      if (!chip) return;
      setActiveTab('sources', true);
      if (window.matchMedia('(max-width: 1180px)').matches) {
        els.evidence.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      showToast('已定位到引用出处列表');
    });

    window.addEventListener('hashchange', function () {
      var id = (window.location.hash || '').replace(/^#/, '');
      if (id && id !== state.activeId) selectQuestion(id, { updateHash: false });
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    renderStats();
    renderQuestionList();
    bindEvents();
    var hashId = (window.location.hash || '').replace(/^#/, '');
    var valid = DATA.items.some(function (item) { return item.id === hashId; });
    selectQuestion(valid ? hashId : DATA.items[0].id, { updateHash: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
