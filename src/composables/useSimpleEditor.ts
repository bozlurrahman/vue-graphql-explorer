/**
 * useSimpleEditor.ts
 *
 * Lightweight textarea-based code editor composable with:
 *   • Syntax highlighting  (GraphQL / JSON)
 *   • Lint underlines      (wavy lines via <canvas> overlay)
 *   • Hover lint tooltip
 *   • Ctrl+Click details   (floating info panel)
 *   • Ctrl+Space autocomplete (positioned dropdown)
 *   • Ctrl+/ toggle comment (GraphQL mode)
 */

import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue-demi';
import { toggleLineComment } from '../lib/format';

// ─── Public types ─────────────────────────────────────────────────────────────

export type SimpleEditorMode = 'graphql' | 'graphql-variables' | 'graphql-results' | 'json' | 'text';

export interface LintDiagnostic {
  /** Start character offset in the document */
  from: number;
  /** End character offset in the document */
  to: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface CompletionItem {
  label: string;
  detail?: string;
  documentation?: string;
  /** Text inserted on accept — defaults to label */
  insertText?: string;
}

export interface ClickInfo {
  token: string;
  from: number;
  to: number;
}

export interface UseSimpleEditorOptions {
  mode: SimpleEditorMode;
  readOnly?: boolean;
  initialValue?: string;

  /** Called on every content change */
  onChange?: (value: string, instance: SimpleEditorInstance) => void;

  /**
   * Called 300 ms after each change — return lint diagnostics.
   * If not provided, no lint underlines are drawn.
   */
  onLint?: (value: string) => LintDiagnostic[] | Promise<LintDiagnostic[]>;

  /**
   * Called when Ctrl+Space is pressed.
   * Return the list of completions to show.
   */
  onComplete?: (value: string, cursorOffset: number) => CompletionItem[] | Promise<CompletionItem[]>;

  /**
   * Called when the user Ctrl+Clicks a token.
   * Return an HTML string (or null) to show in the info panel.
   */
  onClickToken?: (info: ClickInfo, value: string) => string | null | Promise<string | null>;
}

export interface SimpleEditorInstance {
  getValue: () => string;
  /** Replaces the text. With `notify`, `onChange` and `change` fire as for typed input. */
  setValue: (val: string, notify?: boolean) => void;
  refresh: () => void;
  /** Changes the highlighting mode (REST tabs switch the query editor between GraphQL, JSON and text). */
  setMode: (mode: SimpleEditorMode) => void;
  /** Manually push diagnostics (e.g. from an external language server) */
  setDiagnostics: (diags: LintDiagnostic[]) => void;
  on: (event: string, handler: (...args: any[]) => void) => void;
  off: (event: string, handler: (...args: any[]) => void) => void;
  focus: () => void;
  hasFocus: () => boolean;
  destroy: () => void;
}

// ─── Composable ───────────────────────────────────────────────────────────────

export function useSimpleEditor(
  containerRef: Ref<HTMLElement | null>,
  options: UseSimpleEditorOptions,
): Ref<SimpleEditorInstance | null> {
  const editorRef = ref<SimpleEditorInstance | null>(null);

  onMounted(() => {
    const container = containerRef.value;
    if (!container) return;
    editorRef.value = createEditor(container, options);
  });

  onBeforeUnmount(() => {
    editorRef.value?.destroy();
    editorRef.value = null;
  });

  return editorRef as Ref<SimpleEditorInstance | null>;
}

// ─── Core factory (plain TS/DOM — no Vue) ─────────────────────────────────────

function createEditor(container: HTMLElement, options: UseSimpleEditorOptions): SimpleEditorInstance {
  // ── DOM skeleton ────────────────────────────────────────────────────────────
  //
  //  .se-root
  //    ├── pre.se-highlight       ← coloured HTML, pointer-events: none
  //    ├── canvas.se-lint-canvas  ← wavy underlines, pointer-events: none
  //    ├── textarea.se-textarea   ← actual input, colour: transparent
  //    ├── div.se-autocomplete    ← dropdown, z-index: 100
  //    ├── div.se-info-panel      ← ctrl+click popup, z-index: 110
  //    └── div.se-lint-tooltip    ← hover lint message, z-index: 120
  //

  const root = mkEl('div', 'se-root');
  const highlight = mkEl('pre', 'se-highlight') as HTMLPreElement;
  const lintCanvas = mkEl('canvas', 'se-lint-canvas') as HTMLCanvasElement;
  const textarea = mkEl('textarea', 'se-textarea') as HTMLTextAreaElement;
  const acBox = mkEl('div', 'se-autocomplete');
  const infoPanel = mkEl('div', 'se-info-panel');
  const lintTooltip = mkEl('div', 'se-lint-tooltip');

  highlight.setAttribute('aria-hidden', 'true');
  root.append(highlight, lintCanvas, textarea, acBox, infoPanel, lintTooltip);
  container.appendChild(root);

  // ── Textarea bootstrap ──────────────────────────────────────────────────────
  textarea.name = options.mode ?? '';
  textarea.value = options.initialValue ?? '';
  textarea.readOnly = options.readOnly ?? false;
  textarea.spellcheck = false;
  textarea.autocomplete = 'off';
  textarea.setAttribute('autocorrect', 'off');
  textarea.setAttribute('autocapitalize', 'off');

  // ── Internal event bus ─────────────────────────────────────────────────────
  const bus: Record<string, Set<(...a: any[]) => void>> = {};
  const fire = (ev: string, ...args: any[]) => bus[ev]?.forEach(fn => fn(...args));

  // ══════════════════════════════════════════════════════════════════════════════
  // 1. HIGHLIGHT (syntax colouring)
  // ══════════════════════════════════════════════════════════════════════════════

  function updateHighlight() {
    highlight.innerHTML = tokenize(textarea.value, options.mode) + '\n';
  }

  let scrollRafPending = false;

  function syncScroll() {
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
    // Coalesce: scroll fires many times per gesture, but we only need to
    // repaint once per frame.
    if (scrollRafPending) return;
    scrollRafPending = true;
    requestAnimationFrame(() => {
      scrollRafPending = false;
      resizeCanvas();
    });
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // 2. LINT (wavy underlines + hover tooltip)
  // ══════════════════════════════════════════════════════════════════════════════

  let currentDiags: LintDiagnostic[] = [];
  let lintTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleLint() {
    if (!options.onLint) return;
    if (lintTimer) clearTimeout(lintTimer);
    lintTimer = setTimeout(async () => {
      const diags = await options.onLint!(textarea.value);
      setDiagnostics(diags);
    }, 300);
  }

  function setDiagnostics(diags: LintDiagnostic[]) {
    currentDiags = diags;
    drawLint();
  }

  function resizeCanvas() {
    const r = root.getBoundingClientRect();

    if (lintCanvas.width !== r.width || lintCanvas.height !== r.height) {
      lintCanvas.width = r.width;
      lintCanvas.height = r.height;
    }
    drawLint();
  }

  function drawLint() {
    const ctx = lintCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, lintCanvas.width, lintCanvas.height);
    if (!currentDiags.length) return;

    const rootRect = root.getBoundingClientRect();

    for (const d of currentDiags) {
      const rects = charRangeRects(d.from, d.to);
      const color = d.severity === 'error' ? '#f38ba8' : d.severity === 'warning' ? '#f9e2af' : '#89b4fa';

      for (const r of rects) {
        const x = r.left - rootRect.left;
        const y = r.bottom - rootRect.top - 1;
        drawWavy(ctx, x, y, Math.max(r.width, 6), color);
      }
    }
  }

  function drawWavy(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, color: string) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    const amp = 1.8;
    const step = 5;
    let cx = x;
    let up = true;
    ctx.moveTo(cx, y);
    while (cx < x + w) {
      const nx = Math.min(cx + step, x + w);
      ctx.quadraticCurveTo(cx + step / 2, up ? y - amp : y + amp, nx, y);
      cx = nx;
      up = !up;
    }
    ctx.stroke();
  }

  // ── Hover tooltip ───────────────────────────────────────────────────────────

  textarea.addEventListener('mousemove', e => {
    if (!currentDiags.length) {
      hideLintTooltip();
      return;
    }
    const off = charOffsetFromMouse(e.clientX, e.clientY);
    const hit = off >= 0 ? currentDiags.find(d => off >= d.from && off <= d.to) : undefined;
    if (hit) showLintTooltip(hit.message, e.clientX, e.clientY);
    else hideLintTooltip();
  });
  textarea.addEventListener('mouseleave', hideLintTooltip);

  function showLintTooltip(msg: string, mx: number, my: number) {
    lintTooltip.textContent = msg;
    lintTooltip.style.display = 'block';
    const rr = root.getBoundingClientRect();
    lintTooltip.style.left = mx - rr.left + 10 + 'px';
    lintTooltip.style.top = my - rr.top - 40 + 'px';
  }

  function hideLintTooltip() {
    lintTooltip.style.display = 'none';
  }

  /**
   * Resolves a global character offset (into `root`'s concatenated text
   * content) to a concrete (text node, intra-node offset) pair, by walking
   * `root`'s text nodes. Used to build Ranges without ever touching
   * innerHTML — see charRangeRects for why that matters.
   */
  function nodeOffsetAtIndex(root: Node, target: number): { node: Node; offset: number } | null {
    let remaining = target;
    let last: Node | null = null;
    const walker = document.createNodeIterator(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const len = (node.textContent ?? '').length;
      if (remaining <= len) return { node, offset: remaining };
      remaining -= len;
      last = node;
    }
    // target is at/past the end — clamp to the end of the last text node
    if (last) return { node: last, offset: (last.textContent ?? '').length };
    return null;
  }

  // ── Char-offset → pixel rects (via highlight <pre>) ────────────────────────

  function charRangeRects(from: number, to: number): DOMRect[] {
    // Ensure a non-zero-width range even for zero-length diagnostics, so a
    // rect is still produced (drawLint applies its own minimum-width floor).
    const safeTo = Math.max(to, from + 1);

    const start = nodeOffsetAtIndex(highlight, from);
    const end = nodeOffsetAtIndex(highlight, safeTo);
    if (!start || !end) return [];

    const range = document.createRange();
    try {
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    } catch {
      return [];
    }
    return Array.from(range.getClientRects());
  }

  /**
   * Converts a viewport (mx, my) mouse position into a character offset
   * within textarea.value.
   *
   * Uses document.caretRangeFromPoint / caretPositionFromPoint against the
   * `highlight` layer, which mirrors the textarea's exact rendered (and
   * possibly wrapped — this CSS uses white-space: pre-wrap) text. Font-metrics
   * math (row = y / lineHeight, col = accumulated char width) was tried first
   * but can't account for wrapped lines, where one logical '\n'-terminated
   * line spans multiple visual rows — real DOM hit-testing against the
   * already-laid-out `highlight` text handles that correctly for free.
   *
   * The obstacle: per simple-editor.css, `.se-textarea` has z-index: 2 and
   * `.se-highlight` has z-index: 1 — the textarea sits ON TOP. Hit-testing
   * APIs always resolve to the topmost pointer-events-enabled element at that
   * pixel, so they'd normally hit the textarea — which, being a form control,
   * exposes no internal text nodes to the Range API, so the result would
   * never resolve inside `highlight`. To fix this we momentarily disable
   * pointer-events on the textarea and enable them on highlight for the
   * duration of this single synchronous call, then restore both immediately
   * after — this never affects real user input since no event loop turn
   * passes between the toggle and its restoration.
   */
  function charOffsetFromMouse(mx: number, my: number): number {
    const prevTextareaPE = textarea.style.pointerEvents;
    const prevHighlightPE = highlight.style.pointerEvents;

    let container: Node | null = null;
    let startOffset = 0;

    textarea.style.pointerEvents = 'none';
    highlight.style.pointerEvents = 'auto';

    try {
      if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(mx, my);
        if (range) {
          container = range.startContainer;
          startOffset = range.startOffset;
        }
      } else if ((document as any).caretPositionFromPoint) {
        const pos = (document as any).caretPositionFromPoint(mx, my);
        if (pos) {
          container = pos.offsetNode;
          startOffset = pos.offset;
        }
      }
    } finally {
      textarea.style.pointerEvents = prevTextareaPE;
      highlight.style.pointerEvents = prevHighlightPE;
    }

    if (!container || !highlight.contains(container)) return -1;

    let off = 0;
    const walker = document.createNodeIterator(highlight, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (node === container) return off + startOffset;
      off += (node.textContent ?? '').length;
    }
    return -1;
  }

  // ── Cursor pixel position (for popup placement) ─────────────────────────────

  function cursorPixelPos(): { x: number; y: number } {
    const value = textarea.value;
    const pos = textarea.selectionStart;
    const rr = root.getBoundingClientRect();

    // Collapsed ranges (start === end) are unreliable for getClientRects() —
    // several browsers return an empty list rather than a caret rect. Measure
    // a real 1-character span instead and read the caret position off
    // whichever edge is correct.
    let from: number;
    let to: number;
    let useRightEdge: boolean;

    if (pos < value.length) {
      // A character follows the cursor — caret sits at that character's LEFT edge.
      from = pos;
      to = pos + 1;
      useRightEdge = false;
    } else if (pos > 0) {
      // Cursor is at the very end of the document — measure the char before
      // it, caret sits at its RIGHT edge.
      from = pos - 1;
      to = pos;
      useRightEdge = true;
    } else {
      // Empty document, nothing to measure — approximate with highlight's
      // own top-left corner.
      const hr = highlight.getBoundingClientRect();
      return { x: hr.left - rr.left, y: hr.top - rr.top };
    }

    const start = nodeOffsetAtIndex(highlight, from);
    const end = nodeOffsetAtIndex(highlight, to);
    if (!start || !end) return { x: 0, y: 0 };

    const range = document.createRange();
    try {
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    } catch {
      return { x: 0, y: 0 };
    }

    const r = range.getClientRects()[0];
    if (!r) return { x: 0, y: 0 };

    return {
      x: (useRightEdge ? r.right : r.left) - rr.left,
      y: r.bottom - rr.top,
    };
  }

  function placeAt(el: HTMLElement, x: number, y: number) {
    const rw = root.clientWidth;
    const rh = root.clientHeight;
    const ew = el.offsetWidth || 260;
    const eh = el.offsetHeight || 200;
    el.style.left = Math.min(x, Math.max(0, rw - ew - 8)) + 'px';
    el.style.top = y + eh > rh && y > rh / 2 ? y - eh - 8 + 'px' : y + 4 + 'px';
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // 3. AUTOCOMPLETE (Ctrl+Space dropdown)
  // ══════════════════════════════════════════════════════════════════════════════

  let acItems: CompletionItem[] = [];
  let acSelected = 0;
  let acOpen = false;

  function openAc(items: CompletionItem[]) {
    if (!items.length) {
      closeAc();
      return;
    }
    acItems = items;
    acSelected = 0;
    acOpen = true;
    renderAc();
    acBox.style.display = 'block';
    const { x, y } = cursorPixelPos();
    placeAt(acBox, x, y);
  }

  function closeAc() {
    acOpen = false;
    acBox.style.display = 'none';
    acBox.innerHTML = '';
    acItems = [];
  }

  function renderAc() {
    acBox.innerHTML = '';
    acItems.forEach((item, i) => {
      const row = mkEl('div', 'se-ac-item' + (i === acSelected ? ' se-ac-selected' : ''));

      const lbl = mkEl('span', 'se-ac-label');
      lbl.textContent = item.label;
      row.appendChild(lbl);

      if (item.detail) {
        const det = mkEl('span', 'se-ac-detail');
        det.textContent = item.detail;
        row.appendChild(det);
      }

      row.dataset.index = String(i);
      acBox.appendChild(row);
    });
    selectAc(acSelected);
  }

  // Moves the highlight without rebuilding the rows. Rebuilding on hover replaced the row under the pointer, which
  // fired mouseover again, so a click landed on the box instead of a row and picked nothing.
  function selectAc(index: number) {
    acSelected = index;
    Array.from(acBox.children).forEach((row, i) => row.classList.toggle('se-ac-selected', i === index));
    (acBox.children[index] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }

  const acRowIndex = (e: Event) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.se-ac-item');
    return row ? Number(row.dataset.index) : -1;
  };
  acBox.addEventListener('mousedown', e => {
    e.preventDefault(); // keep focus (and the caret) in the textarea
    const index = acRowIndex(e);
    if (index < 0) return;
    acSelected = index;
    acceptAc();
  });
  acBox.addEventListener('mouseover', e => {
    const index = acRowIndex(e);
    if (index >= 0 && index !== acSelected) selectAc(index);
  });

  function acceptAc() {
    const item = acItems[acSelected];
    if (!item) return;
    const insert = item.insertText ?? item.label;
    const pos = textarea.selectionStart;
    const val = textarea.value;
    // Replace the whole word around the caret, so accepting inside a misspelled name leaves no tail behind.
    const ws = wordStart(val, pos);
    const we = wordEnd(val, pos);

    textarea.value = val.slice(0, ws) + insert + val.slice(we);
    const np = ws + insert.length;
    textarea.selectionStart = textarea.selectionEnd = np;

    updateHighlight();
    triggerChange();
    closeAc();
    textarea.focus();
  }

  function wordStart(text: string, pos: number): number {
    let i = pos;
    while (i > 0 && /[\w$]/.test(text[i - 1] || '')) i--;
    return i;
  }

  function wordEnd(text: string, pos: number): number {
    let i = pos;
    while (i < text.length && /[\w$]/.test(text[i] || '')) i++;
    return i;
  }

  async function triggerAc() {
    if (!options.onComplete) return;
    const items = await options.onComplete(textarea.value, textarea.selectionStart);
    openAc(items);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // 4. CTRL+CLICK INFO PANEL
  // ══════════════════════════════════════════════════════════════════════════════

  function showInfo(html: string, mx: number, my: number) {
    infoPanel.innerHTML = html;

    const closeBtn = mkEl('button', 'se-info-close');
    closeBtn.setAttribute('title', 'Close');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', hideInfo);
    infoPanel.prepend(closeBtn);

    infoPanel.style.display = 'block';
    const rr = root.getBoundingClientRect();
    placeAt(infoPanel, mx - rr.left + 8, my - rr.top + 8);
  }

  function hideInfo() {
    infoPanel.style.display = 'none';
    infoPanel.innerHTML = '';
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // 5. EVENT WIRING
  // ══════════════════════════════════════════════════════════════════════════════

  function triggerChange() {
    options.onChange?.(textarea.value, instance);
    fire('change', instance);
    scheduleLint();
  }

  textarea.addEventListener('input', () => {
    updateHighlight();
    triggerChange();
    // Keep AC alive while typing an identifier
    if (acOpen) triggerAc();
  });

  textarea.addEventListener('scroll', syncScroll);
  textarea.addEventListener('focus', () => fire('focus'));
  textarea.addEventListener('blur', () => {
    setTimeout(() => {
      if (!acBox.contains(document.activeElement)) closeAc();
    }, 100);
    fire('blur');
  });

  // ── Ctrl+Click ──────────────────────────────────────────────────────────────
  textarea.addEventListener('click', async e => {
    if (!e.ctrlKey && !e.metaKey) {
      hideInfo();
      return;
    }
    e.preventDefault();

    const pos = textarea.selectionStart;
    const val = textarea.value;
    const ws = wordStart(val, pos);
    let we = pos;
    while (we < val.length && /[\w$]/.test(val[we] || '')) we++;
    const token = val.slice(ws, we);
    if (!token || !options.onClickToken) return;

    hideInfo();
    const html = await options.onClickToken({ token, from: ws, to: we }, val);
    if (html) showInfo(html, e.clientX, e.clientY);
  });

  // ── Keyboard ────────────────────────────────────────────────────────────────
  textarea.addEventListener('keydown', e => {
    const ctrl = e.ctrlKey || e.metaKey;

    // Tab → 2 spaces
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const s = textarea.selectionStart;
      const v = textarea.value;
      textarea.value = v.slice(0, s) + '  ' + v.slice(textarea.selectionEnd);
      textarea.selectionStart = textarea.selectionEnd = s + 2;
      updateHighlight();
      triggerChange();
      return;
    }

    // AC navigation
    if (acOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectAc((acSelected + 1) % acItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectAc((acSelected - 1 + acItems.length) % acItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        acceptAc();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAc();
        return;
      }
    }

    // Ctrl+/ → toggle `# ` comments on the selected lines (GraphQL only; JSON has no comments)
    if (ctrl && e.key === '/' && options.mode === 'graphql' && !textarea.readOnly) {
      e.preventDefault();
      const edit = toggleLineComment(textarea.value, textarea.selectionStart, textarea.selectionEnd);
      textarea.value = edit.text;
      textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
      updateHighlight();
      triggerChange();
      return;
    }

    // Ctrl+Space → autocomplete
    if (ctrl && e.code === 'Space') {
      e.preventDefault();

      triggerAc();
      return;
    }

    // Escape → close panels
    if (e.key === 'Escape') {
      hideInfo();
      return;
    }
  });

  // ── ResizeObserver ──────────────────────────────────────────────────────────
  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(root);

  // ── Initial render ──────────────────────────────────────────────────────────
  updateHighlight();
  scheduleLint();

  // ── Public API ──────────────────────────────────────────────────────────────
  const instance: SimpleEditorInstance = {
    getValue: () => textarea.value,
    setValue: (val, notify) => {
      textarea.value = val;
      updateHighlight();
      if (notify) triggerChange();
      else scheduleLint();
    },
    refresh: () => {
      updateHighlight();
      resizeCanvas();
    },
    setMode: mode => {
      if (options.mode === mode) return;
      options.mode = mode;
      textarea.name = mode;
      setDiagnostics([]);
      updateHighlight();
      scheduleLint();
    },
    setDiagnostics,
    on: (ev, fn) => {
      if (!bus[ev]) bus[ev] = new Set();
      bus[ev].add(fn);
    },
    off: (ev, fn) => bus[ev]?.delete(fn),
    focus: () => textarea.focus(),
    hasFocus: () => document.activeElement === textarea,
    destroy: () => {
      ro.disconnect();
      if (lintTimer) clearTimeout(lintTimer);
      root.parentNode?.removeChild(root);
      Object.values(bus).forEach(s => s.clear());
    },
  };

  return instance;
}

// ─── Tokenisers ───────────────────────────────────────────────────────────────

function mkEl(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Wraps raw (unescaped) text in a highlight span. */
const span = (cls: string, text: string) => `<span class="se-${cls}">${escapeHtml(text)}</span>`;

/**
 * One pass over the text: each alternative of `pattern` is a capture group, matched left to right, so a number
 * or keyword inside a string stays string text. `paint` gets the match and its groups and returns HTML; text
 * between matches is escaped as is.
 */
function scan(code: string, pattern: RegExp, paint: (m: RegExpExecArray) => string): string {
  let out = '';
  let last = 0;
  pattern.lastIndex = 0;
  for (let m = pattern.exec(code); m; m = pattern.exec(code)) {
    if (!m[0]) {
      pattern.lastIndex++;
      continue;
    }
    out += escapeHtml(code.slice(last, m.index)) + paint(m);
    last = m.index + m[0].length;
  }
  return out + escapeHtml(code.slice(last));
}

export function tokenize(code: string, mode: SimpleEditorMode): string {
  if (mode === 'graphql-results') return tokenizeResults(code);
  if (mode === 'json') return tokenizeJSON(code);
  if (mode === 'graphql' || mode === 'graphql-variables') return tokenizeGraphQL(code);
  return escapeHtml(code);
}

/**
 * JSON, plus whole `//` lines: the response pane heads each subscription payload with one. Comment lines are
 * tokenized apart from the JSON, so the numbers in them stay comment text.
 */
function tokenizeResults(code: string): string {
  if (!code.includes('//')) return tokenizeJSON(code);
  return code
    .split('\n')
    .map(line => (/^\s*\/\//.test(line) ? `<span class="se-comment">${escapeHtml(line)}</span>` : tokenizeJSON(line)))
    .join('\n');
}

// String (an unclosed one runs to the end of the line), then whether it is a key, keyword, number.
const JSON_TOKENS = /("(?:[^"\\\n]|\\.)*"?)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

function tokenizeJSON(code: string): string {
  return scan(code, JSON_TOKENS, ([, str, colon, keyword, num]) => {
    if (str !== undefined) return colon ? span('key', str) + escapeHtml(colon) : span('string', str);
    return keyword ? span('keyword', keyword) : span('number', num);
  });
}

const GRAPHQL_KEYWORDS = new Set(
  'query mutation subscription fragment on true false null scalar type interface union enum input extend implements directive repeatable schema'.split(
    ' ',
  ),
);
const GRAPHQL_TOKENS =
  /(#[^\n]*)|("""[\s\S]*?(?:"""|$)|"(?:[^"\\\n]|\\.)*"?)|(\$[A-Za-z_]\w*)|(@[A-Za-z_]\w*)|([A-Za-z_]\w*)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

const COLON_AHEAD = /\s*:/y;

function tokenizeGraphQL(code: string): string {
  return scan(code, GRAPHQL_TOKENS, m => {
    const [, comment, str, variable, directive, name, num] = m;
    if (comment !== undefined) return span('comment', comment);
    if (str !== undefined) return span('string', str);
    if (variable !== undefined) return span('variable', variable);
    if (directive !== undefined) return span('directive', directive);
    if (name !== undefined) {
      if (GRAPHQL_KEYWORDS.has(name)) return span('keyword', name);
      if (/^[A-Z]/.test(name)) return span('type', name);
      // Field and argument names before a colon.
      COLON_AHEAD.lastIndex = m.index + name.length;
      if (/^[a-z_]/.test(name) && COLON_AHEAD.test(code)) return span('arg', name);
      return escapeHtml(name);
    }
    return span('number', num);
  });
}
