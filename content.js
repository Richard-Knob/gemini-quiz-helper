(() => {
  if (window.__geminiQuizHelperLoaded) return;
  window.__geminiQuizHelperLoaded = true;

  const ext = typeof browser !== 'undefined' ? browser : chrome;
  let toggleKey = '`';
  let stealthHidden = false;
  let activeMarkers = []; // { el, node, isOrder }
  let lastSolvedSignature = '';

  const wrap = document.createElement('div');
  wrap.className = 'qh-corner-wrap';

  const ghostBox = document.createElement('div');
  ghostBox.className = 'qh-ghost-answer';

  const sneakyBtn = document.createElement('button');
  sneakyBtn.type = 'button';
  sneakyBtn.className = 'qh-sneaky-btn';
  sneakyBtn.textContent = '· · ·';
  sneakyBtn.title = 'Solve current question (Alt+Q)';

  wrap.appendChild(ghostBox);
  wrap.appendChild(sneakyBtn);
  document.body.appendChild(wrap);

  const overlayLayer = document.createElement('div');
  overlayLayer.className = 'qh-overlay-layer';
  document.body.appendChild(overlayLayer);

  function applyOpacity(pct) {
    const val = Math.min(1, Math.max(0.05, (Number(pct) || 35) / 100));
    document.documentElement.style.setProperty('--qh-hint-opacity', String(val));
  }

  function setStealthHidden(hidden) {
    stealthHidden = Boolean(hidden);
    document.documentElement.classList.toggle('qh-stealth-hidden', stealthHidden);
  }

  ext.storage.local
    .get(['toggleKey', 'hintOpacity'])
    .then((data) => {
      if (data?.toggleKey) toggleKey = data.toggleKey;
      if (data?.hintOpacity !== undefined) applyOpacity(data.hintOpacity);
    })
    .catch(() => {});

  function showHint(text, isError = false) {
    ghostBox.textContent = text;
    ghostBox.classList.add('qh-visible');
    ghostBox.classList.toggle('qh-error', isError);
  }

  function clearPageHints() {
    activeMarkers = [];
    lastSolvedSignature = '';
    overlayLayer.innerHTML = '';
    ghostBox.classList.remove('qh-visible');
  }

  function positionMarker(el, node, isOrder) {
    if (!document.body.contains(el) || !isVisible(el)) {
      node.style.display = 'none';
      return;
    }
    const rect = el.getBoundingClientRect();
    node.style.display = '';
    const cy = rect.top + rect.height / 2;
    const size = Math.max(14, Math.min(40, Math.round(rect.height / 3)));

    if (isOrder) {
      node.style.fontSize = `${size}px`;
      node.style.top = `${Math.round(cy)}px`;
      node.style.left = `${Math.round(rect.right - size - 10)}px`;
    } else {
      node.style.width = `${size}px`;
      node.style.height = `${size}px`;
      node.style.top = `${Math.round(cy)}px`;
      node.style.left = `${Math.round(rect.right - size - 12)}px`;
    }
  }

  function repositionAllMarkers() {
    for (const item of activeMarkers) {
      positionMarker(item.el, item.node, item.isOrder);
    }
  }

  window.addEventListener('scroll', repositionAllMarkers, true);
  window.addEventListener('resize', repositionAllMarkers);

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 12 && rect.height > 12;
  }

  function dedupeContainers(elements) {
    return elements.filter(
      (el) => !elements.some((other) => other !== el && other.contains(el))
    );
  }

  function detectOrderHint(question, elements) {
    if (elements.some((el) => el.getAttribute('draggable') === 'true')) return 'order';
    if (elements.some((el) => /jumble|order|sort/i.test(el.getAttribute('data-functional-selector') || ''))) {
      return 'order';
    }
    if (/seřaď|pořadí|chronolog|arrange|order|sort/i.test(question)) return 'order';
    return 'choice';
  }

  function extractQuizData() {
    const host = window.location.hostname;

    // 1. Oficiální Kahoot
    if (host.includes('kahoot.it')) {
      const qEl =
        document.querySelector('[data-functional-selector="block-title"]') ||
        document.querySelector('[data-functional-selector="question-title"]');
      const ansEls = Array.from(
        document.querySelectorAll(
          '[data-functional-selector^="answer-"], [data-functional-selector^="jumble-"]'
        )
      ).filter(isVisible);
      const question = qEl?.innerText?.trim() || '';
      const answers = ansEls.map((el) => el.innerText.trim()).filter(Boolean);
      if (question || answers.length > 0) {
        return {
          question,
          answers,
          answerElements: ansEls,
          hintType: detectOrderHint(question, ansEls)
        };
      }
    }

    // 2. Blooket
    if (host.includes('blooket.com')) {
      const qEl = document.querySelector('[class*="questionText"]');
      const ansEls = Array.from(
        document.querySelectorAll('[class*="answerText"], [class*="answerContainer"]')
      ).filter(isVisible);
      const question = qEl?.innerText?.trim() || '';
      const answers = [...new Set(ansEls.map((el) => el.innerText.trim()).filter(Boolean))];
      if (question || answers.length > 0) {
        return {
          question,
          answers,
          answerElements: ansEls,
          hintType: detectOrderHint(question, ansEls)
        };
      }
    }

    // 3. Self-hosted Kahoot / obecné kvízy
    const explicitQ = document.querySelector(
      '[data-quiz-question], [class*="question-text"], [class*="questionText"], [class*="question-title"], [class*="questionTitle"], [class*="question"]'
    );
    const explicitAns = dedupeContainers(
      Array.from(
        document.querySelectorAll(
          '[data-quiz-answer], [class*="answer"], [class*="option"], [class*="choice"], [class*="jumble"], [draggable="true"]'
        )
      ).filter((el) => !wrap.contains(el) && isVisible(el) && el.innerText.trim().length > 0 && el.innerText.trim().length < 200)
    );

    if (explicitAns.length >= 2) {
      const qText =
        explicitQ?.innerText?.trim() ||
        document.querySelector('h1, h2, h3')?.innerText?.trim() ||
        '';
      return {
        question: qText,
        answers: explicitAns.map((el) => el.innerText.trim()),
        answerElements: explicitAns,
        hintType: detectOrderHint(qText, explicitAns)
      };
    }

    // 4. Fallback: klikací prvky (button, role=button, cursor: pointer) + nadpis
    const headingEl = Array.from(document.querySelectorAll('h1, h2, h3, [class*="title"], [class*="prompt"]'))
      .filter((el) => !wrap.contains(el) && isVisible(el))
      .find((el) => el.innerText.trim().length > 3);

    const clickable = dedupeContainers(
      Array.from(document.querySelectorAll('button, [role="button"], [draggable="true"], div, li, a'))
        .filter((el) => !wrap.contains(el) && isVisible(el))
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.height > 320 || rect.width > 950) return false;
          const isBtn = el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.getAttribute('draggable') === 'true';
          const isPointer = window.getComputedStyle(el).cursor === 'pointer';
          if (!isBtn && !isPointer) return false;
          const txt = el.innerText.trim();
          return txt.length > 0 && txt.length < 180;
        })
    );

    if (clickable.length >= 2 && clickable.length <= 10) {
      const qText = headingEl?.innerText?.trim() || document.body.innerText.split('\n').map((s) => s.trim()).find((s) => s.length > 4) || '';
      return {
        question: qText,
        answers: clickable.map((el) => el.innerText.trim()),
        answerElements: clickable,
        hintType: detectOrderHint(qText, clickable)
      };
    }

    const fallbackText = document.body.innerText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 1)
      .slice(0, 20)
      .join('\n');

    return { question: fallbackText, answers: [], answerElements: [], hintType: 'choice' };
  }

  function makeSignature(question, answers) {
    return `${window.location.href}::${question}::${answers.join('|')}`;
  }

  function checkSlideChanged() {
    if (activeMarkers.length === 0 && !ghostBox.classList.contains('qh-visible')) return;

    // Pokud některý označený prvek zmizel ze stránky nebo se skryl
    if (activeMarkers.some((item) => !document.body.contains(item.el) || !isVisible(item.el))) {
      clearPageHints();
      return;
    }

    // Pokud se změnil text otázky nebo odpovědí
    if (lastSolvedSignature) {
      const current = extractQuizData();
      const currentSig = makeSignature(current.question, current.answers);
      if (currentSig !== lastSolvedSignature) {
        clearPageHints();
      }
    }
  }

  const observer = new MutationObserver((mutations) => {
    const onlyOwn = mutations.every(
      (m) => wrap.contains(m.target) || overlayLayer.contains(m.target)
    );
    if (!onlyOwn) {
      checkSlideChanged();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  setInterval(checkSlideChanged, 300);

  function addMarker(el, className, text, isOrder) {
    const node = document.createElement('div');
    node.className = className;
    if (text) node.textContent = text;
    overlayLayer.appendChild(node);
    positionMarker(el, node, isOrder);
    activeMarkers.push({ el, node, isOrder });
  }

  function renderResultHints(result, answerElements, signature) {
    clearPageHints();
    lastSolvedSignature = signature;

    if (result.type === 'order' && Array.isArray(result.orderedIndices) && result.orderedIndices.length > 0) {
      result.orderedIndices.forEach((itemIndex, position) => {
        const el = answerElements[itemIndex];
        if (!el) return;
        addMarker(el, 'qh-order-num', String(position + 1), true);
      });
      return;
    }

    let matchedAny = false;
    if (Array.isArray(result.correctIndices) && result.correctIndices.length > 0) {
      for (const idx of result.correctIndices) {
        const el = answerElements[idx];
        if (!el) continue;
        addMarker(el, 'qh-choice-circle', '', false);
        matchedAny = true;
      }
    }

    if (!matchedAny && result.answerText && answerElements.length > 0) {
      const norm = result.answerText.toLowerCase().trim();
      for (const el of answerElements) {
        const txt = el.innerText.trim().toLowerCase();
        if (txt && (norm.includes(txt) || txt.includes(norm))) {
          addMarker(el, 'qh-choice-circle', '', false);
          matchedAny = true;
        }
      }
    }

    if (!matchedAny && result.answerText) {
      showHint(result.answerText, false);
    }
  }

  async function solveCurrentQuestion() {
    const { question, answers, answerElements, hintType } = extractQuizData();
    const signature = makeSignature(question, answers);
    console.debug('[QuizHelper] extracted:', { question, answers, count: answerElements.length, hintType });

    if (!question) {
      showHint('No question detected.', true);
      return;
    }

    sneakyBtn.textContent = '...';
    try {
      const res = await ext.runtime.sendMessage({
        type: 'ASK_GEMINI',
        question,
        answers,
        hintType
      });
      console.debug('[QuizHelper] gemini response:', res);
      if (!res?.ok) {
        showHint(res?.error || 'Error', true);
      } else {
        renderResultHints(res.result, answerElements, signature);
      }
    } catch (err) {
      showHint(err?.message || 'Extension error', true);
    } finally {
      sneakyBtn.textContent = '· · ·';
    }
  }

  sneakyBtn.addEventListener('click', solveCurrentQuestion);

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;

    if (e.altKey && e.key.toLowerCase() === 'q') {
      e.preventDefault();
      solveCurrentQuestion();
      return;
    }

    if ((e.altKey && e.key.toLowerCase() === 'h') || (!isTyping && e.key === toggleKey)) {
      e.preventDefault();
      setStealthHidden(!stealthHidden);
    }
  });

  ext.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'SET_OPACITY') {
      applyOpacity(msg.hintOpacity);
    } else if (msg?.type === 'SOLVE_FROM_POPUP') {
      solveCurrentQuestion();
    }
  });
})();
