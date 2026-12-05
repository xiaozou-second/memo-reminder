// tools/minify.mjs
// 零依赖、保守的 Web 资源压缩器：只删注释、压空白，不重命名、不改变语义。
// 安全优先：JS 的正则/除法歧义、ASI、模板字符串等不确定场景保持原样。

const BACKTICK = String.fromCharCode(96);
const LF = String.fromCharCode(10);
const NUL = String.fromCharCode(0);

const ID_START_RE = /[\p{ID_Start}$_]/u;
const ID_CONTINUE_RE = /[\p{ID_Continue}$\u200c\u200d]/u;
const WHITESPACE_RE = /[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/;
const LINE_BREAK_RE = /[\n\r\u2028\u2029]/;

function isWhitespace(ch) {
  return ch !== undefined && WHITESPACE_RE.test(ch);
}

function isLineBreak(ch) {
  return ch !== undefined && LINE_BREAK_RE.test(ch);
}

function isDigit(ch) {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

function isIdentifierStartAt(source, index) {
  const cp = source.codePointAt(index);
  if (cp === undefined) return false;
  return ID_START_RE.test(String.fromCodePoint(cp));
}

function isIdentifierPartChar(ch) {
  if (ch === undefined) return false;
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  return ID_CONTINUE_RE.test(String.fromCodePoint(cp));
}

// ---------------- JS 词法 ----------------

const PUNCTUATORS = [
  ">>>=", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??=",
  "...", "=>", "++", "--", "==", "!=", "<=", ">=", "&&", "||", "??", "?.",
  "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "**",
  "{", "}", "(", ")", "[", "]", ";", ",", "<", ">", "+", "-", "*", "/",
  "%", "&", "|", "^", "!", "~", "?", ":", "=", ".", "#", "@",
];

function matchPunctuator(source, index) {
  for (const punctuator of PUNCTUATORS) {
    if (source.startsWith(punctuator, index)) return punctuator;
  }
  return "";
}

function scanString(source, start) {
  const quote = source[start];
  const length = source.length;
  let index = start + 1;
  while (index < length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      if (source[index - 1] === "\r" && source[index] === "\n") index += 1;
      continue;
    }
    if (ch === quote) return index + 1;
    if (isLineBreak(ch)) throw new Error("JS 字符串未闭合（位置 " + start + "）");
    index += 1;
  }
  throw new Error("JS 字符串未闭合（位置 " + start + "）");
}

function scanNumber(source, start) {
  const length = source.length;
  let index = start;
  if (source[index] === "0" && /[xXbBoO]/.test(source[index + 1] || "")) {
    index += 2;
    while (index < length && /[0-9a-fA-F_]/.test(source[index])) index += 1;
  } else {
    while (index < length && /[0-9_]/.test(source[index])) index += 1;
    if (source[index] === ".") {
      index += 1;
      while (index < length && /[0-9_]/.test(source[index])) index += 1;
    }
    if (source[index] === "e" || source[index] === "E") {
      let cursor = index + 1;
      if (source[cursor] === "+" || source[cursor] === "-") cursor += 1;
      if (/[0-9]/.test(source[cursor] || "")) {
        index = cursor;
        while (index < length && /[0-9_]/.test(source[index])) index += 1;
      }
    }
  }
  if (source[index] === "n") index += 1;
  return index;
}

function scanIdentifier(source, start) {
  const length = source.length;
  let index = start;
  while (index < length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    const cp = source.codePointAt(index);
    const text = String.fromCodePoint(cp);
    if (!ID_CONTINUE_RE.test(text)) break;
    index += text.length;
  }
  return index;
}

function tryScanRegex(source, start) {
  const length = source.length;
  let index = start + 1;
  let inClass = false;
  while (index < length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (isLineBreak(ch)) return -1;
    if (inClass) {
      if (ch === "]") inClass = false;
      index += 1;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      index += 1;
      continue;
    }
    if (ch === "/") {
      index += 1;
      while (index < length && /[a-z]/i.test(source[index])) index += 1;
      return index;
    }
    index += 1;
  }
  return -1;
}

// 除法上下文中的 "/"：若能找到像正则结尾的 "/.../" 片段，就整段原样保留。
function tryAmbiguousRegexSpan(source, start) {
  const length = source.length;
  let index = start + 1;
  let inClass = false;
  while (index < length) {
    const ch = source[index];
    if (isLineBreak(ch)) return -1;
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      index += 1;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      index += 1;
      continue;
    }
    if (ch === "/" && (source[index + 1] === "/" || source[index + 1] === "*")) return -1;
    if (ch === "/") {
      let cursor = index + 1;
      while (cursor < length && /[a-z]/.test(source[cursor])) cursor += 1;
      const after = source[cursor];
      const plausible =
        after === undefined ||
        isWhitespace(after) ||
        ";,)]}.?:+-*/%&|^!<>=".includes(after);
      if (plausible && index > start + 1) return cursor;
    }
    index += 1;
  }
  return -1;
}

// 模板字符串：整段原样保留，只需找到正确的结束位置。
function scanTemplate(source, start) {
  const length = source.length;
  let index = start + 1;
  while (index < length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === BACKTICK) return index + 1;
    if (ch === "$" && source[index + 1] === "{") {
      index = scanTemplateExpression(source, index + 2);
      continue;
    }
    index += 1;
  }
  throw new Error("JS 模板字符串未闭合（位置 " + start + "）");
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  "return", "typeof", "instanceof", "in", "of", "new", "delete", "void",
  "throw", "case", "do", "else", "yield", "await", "let", "const", "var",
  "if", "while", "for", "switch", "catch", "try", "finally", "function",
  "class", "extends", "export", "default", "import",
]);

function scanTemplateExpression(source, start) {
  const length = source.length;
  let index = start;
  let depth = 0;
  let lastKind = "operator";
  while (index < length) {
    const ch = source[index];
    if (isWhitespace(ch)) {
      index += 1;
      continue;
    }
    if (ch === "/" && source[index + 1] === "/") {
      index += 2;
      while (index < length && !isLineBreak(source[index])) index += 1;
      continue;
    }
    if (ch === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) throw new Error("JS 模板表达式内块注释未闭合（位置 " + index + "）");
      index = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      index = scanString(source, index);
      lastKind = "value";
      continue;
    }
    if (ch === BACKTICK) {
      index = scanTemplate(source, index);
      lastKind = "value";
      continue;
    }
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      index += 1;
      lastKind = "operator";
      continue;
    }
    if (ch === "}") {
      if (depth === 0) return index + 1;
      depth -= 1;
      index += 1;
      lastKind = "value";
      continue;
    }
    if (ch === "/") {
      if (lastKind === "operator") {
        const end = tryScanRegex(source, index);
        if (end > 0) {
          index = end;
          lastKind = "value";
          continue;
        }
      }
      index += 1;
      lastKind = "operator";
      continue;
    }
    if (isDigit(ch) || (ch === "." && isDigit(source[index + 1]))) {
      index = scanNumber(source, index);
      lastKind = "value";
      continue;
    }
    if (isIdentifierStartAt(source, index)) {
      const end = scanIdentifier(source, index);
      const text = source.slice(index, end);
      index = end;
      lastKind = REGEX_PRECEDING_KEYWORDS.has(text) ? "operator" : "value";
      continue;
    }
    const punctuator = matchPunctuator(source, index);
    if (!punctuator) {
      index += 1;
      lastKind = "operator";
      continue;
    }
    index += punctuator.length;
    lastKind =
      punctuator === ")" || punctuator === "]" || punctuator === "}" || punctuator === "++" || punctuator === "--"
        ? "value"
        : "operator";
  }
  throw new Error("JS 模板表达式未闭合（位置 " + start + "）");
}

const REGEX_PRECEDING_PUNCTUATORS = new Set([
  "(", "[", "{", ",", ";", ":", "?", "=>", "=", "==", "===", "!=", "!==",
  "!", "~", "&&", "||", "??", "+", "-", "*", "%", "**", "&", "|", "^", "<",
  ">", "<=", ">=", "<<", ">>", ">>>", "+=", "-=", "*=", "%=", "**=", "<<=",
  ">>=", ">>>=", "&=", "|=", "^=", "&&=", "||=", "??=", "...",
]);

const CONTROL_PAREN_KEYWORDS = new Set(["if", "while", "for", "switch", "catch", "with"]);

const BLOCK_AFTER_IDENTIFIERS = new Set(["else", "try", "finally", "do", "class", "catch"]);

function braceKindFor(last, beforeLast) {
  if (!last) return "block";
  if (last.type === "punct") {
    if (last.text === ")" || last.text === "=>" || last.text === ";" || last.text === "}") return "block";
    return "object";
  }
  if (last.type === "ident") {
    if (BLOCK_AFTER_IDENTIFIERS.has(last.text)) return "block";
    if (beforeLast && beforeLast.type === "ident" && beforeLast.text === "class") return "block";
    return "object";
  }
  return "object";
}

function isControlParenKeyword(token) {
  return Boolean(token && token.type === "ident" && CONTROL_PAREN_KEYWORDS.has(token.text));
}

function popFrame(frames, type) {
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    if (frames[index].type === type) return frames.splice(index, 1)[0];
  }
  return null;
}

function applyFrame(token, frames, last, beforeLast) {
  const text = token.text;
  if (text === "(") {
    const control = isControlParenKeyword(last) ||
      Boolean(last && last.type === "ident" && last.text === "await" && beforeLast && beforeLast.type === "ident" && beforeLast.text === "for");
    frames.push({ type: "paren", control: control });
  } else if (text === "[") {
    frames.push({ type: "bracket" });
  } else if (text === "{") {
    frames.push({ type: "brace", kind: braceKindFor(last, beforeLast) });
  } else if (text === ")") {
    const frame = popFrame(frames, "paren");
    token.controlParen = Boolean(frame && frame.control);
  } else if (text === "]") {
    popFrame(frames, "bracket");
  } else if (text === "}") {
    const frame = popFrame(frames, "brace");
    token.blockEnd = Boolean(frame && frame.kind === "block");
  }
}

function canStartRegex(last) {
  if (!last) return true;
  if (last.type === "ident") return REGEX_PRECEDING_KEYWORDS.has(last.text);
  if (last.type === "punct") {
    if (last.text === ")") return last.controlParen === true;
    if (last.text === "]") return false;
    if (last.text === "}") return last.blockEnd === true;
    if (last.text === "++" || last.text === "--") return false;
    return REGEX_PRECEDING_PUNCTUATORS.has(last.text);
  }
  return false;
}

function tokenizeJs(source) {
  const tokens = [];
  const length = source.length;
  let index = 0;
  let newlineBefore = false;
  let last = null;
  let beforeLast = null;
  const frames = [];
  while (index < length) {
    const ch = source[index];
    if (isWhitespace(ch)) {
      if (isLineBreak(ch)) newlineBefore = true;
      index += 1;
      continue;
    }
    if (ch === "/" && source[index + 1] === "/") {
      index += 2;
      while (index < length && !isLineBreak(source[index])) index += 1;
      continue;
    }
    if (ch === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) throw new Error("JS 块注释未闭合（位置 " + index + "）");
      if (LINE_BREAK_RE.test(source.slice(index, end + 2))) newlineBefore = true;
      index = end + 2;
      continue;
    }
    let token = null;
    if (ch === '"' || ch === "'") {
      const end = scanString(source, index);
      token = { type: "string", text: source.slice(index, end) };
      index = end;
    } else if (ch === BACKTICK) {
      const end = scanTemplate(source, index);
      token = { type: "template", text: source.slice(index, end) };
      index = end;
    } else if (ch === "/") {
      let end = -1;
      if (canStartRegex(last)) end = tryScanRegex(source, index);
      if (end > 0) {
        token = { type: "regex", text: source.slice(index, end) };
        index = end;
      } else {
        const rawEnd = tryAmbiguousRegexSpan(source, index);
        if (rawEnd > 0) {
          token = { type: "raw", text: source.slice(index, rawEnd) };
          index = rawEnd;
        } else {
          const punctuator = matchPunctuator(source, index);
          token = { type: "punct", text: punctuator };
          index += punctuator.length;
        }
      }
    } else if (isDigit(ch) || (ch === "." && isDigit(source[index + 1]))) {
      const end = scanNumber(source, index);
      token = { type: "number", text: source.slice(index, end) };
      index = end;
    } else if (isIdentifierStartAt(source, index)) {
      const end = scanIdentifier(source, index);
      token = { type: "ident", text: source.slice(index, end) };
      index = end;
    } else {
      let punctuator = matchPunctuator(source, index);
      if (!punctuator) throw new Error("无法识别的 JS 字符 " + JSON.stringify(ch) + "（位置 " + index + "）");
      if (punctuator === "?." && isDigit(source[index + 2])) punctuator = "?";
      token = { type: "punct", text: punctuator };
      index += punctuator.length;
    }
    if (token.type === "punct") applyFrame(token, frames, last, beforeLast);
    token.newlineBefore = newlineBefore;
    newlineBefore = false;
    tokens.push(token);
    beforeLast = last;
    last = token;
  }
  return tokens;
}

// ---------------- JS 输出 ----------------

const RESTRICTED_KEYWORDS = new Set(["return", "throw", "break", "continue", "yield", "await", "async"]);

const NON_ENDING_IDENTIFIERS = new Set([
  "var", "let", "const", "if", "else", "for", "while", "do", "switch", "case",
  "default", "try", "catch", "finally", "function", "class", "import", "export",
  "extends", "new", "delete", "typeof", "void", "in", "instanceof", "return",
  "throw", "break", "continue", "yield", "await",
]);

const CONTINUATION_PUNCTUATORS = new Set([
  "(", "[", ".", "?.", "?", ":", ",", ";", ")", "]", "}", "+", "-", "*", "/",
  "%", "**", "&", "|", "^", "&&", "||", "??", "<", ">", "<=", ">=", "==",
  "===", "!=", "!==", "<<", ">>", ">>>", "=", "+=", "-=", "*=", "%=", "**=",
  "<<=", ">>=", ">>>=", "&=", "|=", "^=", "&&=", "||=", "??=", "=>", "...",
]);

// 只有可能粘成新 token / 注释起始的相邻符号才需要补空格。
const JS_MERGE_PAIRS = new Set([
  "++", "--", "//", "/*", "==", "!=", "<=", ">=", "&&", "||", "??", "?.",
  "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "**", "=>",
  "->", "<!", "!-", "..",
]);

function canEndJsExpression(token) {
  if (!token) return false;
  if (token.type === "ident") return !NON_ENDING_IDENTIFIERS.has(token.text);
  if (token.type === "punct") {
    if (token.text === ")") return token.controlParen !== true;
    if (token.text === "]" || token.text === "}" || token.text === "++" || token.text === "--") return true;
    return false;
  }
  return true;
}

function shouldKeepNewline(prev, token) {
  if (!token.newlineBefore) return false;
  if (prev.type === "ident" && RESTRICTED_KEYWORDS.has(prev.text)) return true;
  if (!canEndJsExpression(prev)) return false;
  if (token.type === "ident" && (token.text === "in" || token.text === "instanceof")) return false;
  if (token.type === "template") return false;
  if (token.type === "punct") {
    if (token.text === "++" || token.text === "--") return true;
    if (token.text[0] === "/") return true;
    if (CONTINUATION_PUNCTUATORS.has(token.text)) return false;
    return true;
  }
  return true;
}

function needsJsSpace(prev, token) {
  const left = prev.text;
  const right = token.text;
  const lastChar = left[left.length - 1];
  const firstChar = right[0];
  const lastIsWord = isIdentifierPartChar(lastChar);
  const firstIsWord = isIdentifierPartChar(firstChar);
  if (lastIsWord && firstIsWord) return true;
  if ((prev.type === "regex" || prev.type === "raw") && firstIsWord) return true;
  if ((prev.type === "regex" || prev.type === "raw") && lastChar === "/" && (firstChar === "/" || firstChar === "*")) return true;
  if ((prev.type === "regex" || prev.type === "raw") && firstChar === ".") return true;
  if (prev.type === "number" && firstChar === ".") return true;
  if (prev.type === "punct" && token.type === "punct" && JS_MERGE_PAIRS.has(lastChar + firstChar)) {
    return true;
  }
  if (lastChar === "?" && firstChar === ".") return true;
  return false;
}

function emitJs(tokens) {
  let output = "";
  let prev = null;
  for (const token of tokens) {
    if (prev) {
      if (token.newlineBefore) {
        if (shouldKeepNewline(prev, token)) output += LF;
        else if (needsJsSpace(prev, token)) output += " ";
      } else if (needsJsSpace(prev, token)) {
        output += " ";
      }
    }
    output += token.text;
    prev = token;
  }
  return output;
}

export function minifyJs(source) {
  if (typeof source !== "string") throw new TypeError("minifyJs 需要字符串");
  const tokens = tokenizeJs(source);
  const output = emitJs(tokens);
  // 自检：压缩前后 token 文本序列必须完全一致，防止空白删除把 token 粘连。
  const verification = tokenizeJs(output);
  const before = tokens.map(function (token) { return token.text; }).join(NUL);
  const after = verification.map(function (token) { return token.text; }).join(NUL);
  if (before !== after) throw new Error("minifyJs 自检失败：压缩后 token 序列发生变化");
  if (/[\r\u2028\u2029]/.test(output)) throw new Error("minifyJs 自检失败：输出残留异常换行符");
  return output;
}

// ---------------- CSS ----------------

const CSS_REMOVE_SPACE_BEFORE = new Set(["}", ";", ",", ")", "{", ">", "~", "!"]);
const CSS_REMOVE_SPACE_AFTER = new Set(["{", "}", ";", ",", "(", ":", ">", "~", "!"]);

function isCssWordChar(ch) {
  if (ch === undefined) return false;
  if (/[0-9A-Za-z_-]/.test(ch)) return true;
  const cp = ch.codePointAt(0);
  return cp !== undefined && cp > 127;
}

function scanCssString(source, start) {
  const quote = source[start];
  const length = source.length;
  let index = start + 1;
  while (index < length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === quote) return index + 1;
    if (isLineBreak(ch)) throw new Error("CSS 字符串未闭合（位置 " + start + "）");
    index += 1;
  }
  throw new Error("CSS 字符串未闭合（位置 " + start + "）");
}

// start 指向 url( 中的 "("，返回 ")" 之后的下标。
function scanCssUrl(source, start) {
  const length = source.length;
  let index = start + 1;
  while (index < length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      index = scanCssString(source, index);
      continue;
    }
    if (ch === ")") return index + 1;
    index += 1;
  }
  throw new Error("CSS url() 未闭合（位置 " + start + "）");
}

function cssNeedsSpace(prevChar, nextChar) {
  if (!prevChar) return false;
  if (CSS_REMOVE_SPACE_BEFORE.has(nextChar) || CSS_REMOVE_SPACE_AFTER.has(prevChar)) return false;
  // calc() 里 + - 两侧必须有空白，统一保留。
  if (prevChar === "+" || prevChar === "-" || nextChar === "+" || nextChar === "-") return true;
  if (isCssWordChar(prevChar) && isCssWordChar(nextChar)) return true;
  if (isCssWordChar(prevChar) && nextChar === "(") return true;
  if (prevChar === ")" && isCssWordChar(nextChar)) return true;
  if (prevChar === ")" && nextChar === "(") return true;
  return true;
}

function countCssBraces(source) {
  let open = 0;
  let close = 0;
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    if (ch === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) break;
      index = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      index = scanCssString(source, index);
      continue;
    }
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === "{") open += 1;
    else if (ch === "}") close += 1;
    index += 1;
  }
  return { open: open, close: close };
}

export function minifyCss(source) {
  if (typeof source !== "string") throw new TypeError("minifyCss 需要字符串");
  const length = source.length;
  let index = 0;
  let output = "";
  let prevChar = "";
  let pendingSpace = false;

  function emitUnit(text, lastChar) {
    if (pendingSpace && cssNeedsSpace(prevChar, text[0])) output += " ";
    pendingSpace = false;
    output += text;
    prevChar = lastChar;
  }

  while (index < length) {
    const ch = source[index];
    if (isWhitespace(ch)) {
      pendingSpace = true;
      index += 1;
      continue;
    }
    if (ch === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) throw new Error("CSS 注释未闭合（位置 " + index + "）");
      pendingSpace = true;
      index = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = scanCssString(source, index);
      emitUnit(source.slice(index, end), ch);
      index = end;
      continue;
    }
    if (
      (ch === "u" || ch === "U") &&
      source.slice(index, index + 4).toLowerCase() === "url(" &&
      !isCssWordChar(prevChar)
    ) {
      const end = scanCssUrl(source, index + 3);
      emitUnit(source.slice(index, end), ")");
      index = end;
      continue;
    }
    if (ch === "\\") {
      emitUnit(source.slice(index, index + 2), source[index + 1] || ch);
      index += 2;
      continue;
    }
    if (ch === ";") {
      // 去掉 } 之前多余的分号
      let cursor = index + 1;
      let remove = false;
      while (cursor < length) {
        const next = source[cursor];
        if (isWhitespace(next)) {
          cursor += 1;
          continue;
        }
        if (next === "/" && source[cursor + 1] === "*") {
          const end = source.indexOf("*/", cursor + 2);
          if (end < 0) break;
          cursor = end + 2;
          continue;
        }
        remove = next === "}";
        break;
      }
      if (remove) {
        index += 1;
        continue;
      }
    }
    emitUnit(ch, ch);
    index += 1;
  }

  const before = countCssBraces(source);
  const after = countCssBraces(output);
  if (before.open !== after.open || before.close !== after.close) {
    throw new Error("minifyCss 自检失败：花括号数量变化");
  }
  return output.trim();
}

// ---------------- HTML ----------------

const HTML_INLINE_TAGS = new Set([
  "a", "abbr", "b", "bdi", "bdo", "br", "button", "cite", "code", "data",
  "dfn", "em", "i", "img", "input", "kbd", "label", "mark", "meter", "output",
  "progress", "q", "ruby", "s", "samp", "select", "small", "span", "strong",
  "sub", "sup", "svg", "textarea", "time", "u", "var", "wbr", "use", "path",
  "circle", "rect", "symbol", "g", "defs", "lineargradient", "line",
  "polyline", "polygon", "ellipse", "text", "tspan", "stop", "option",
]);

const HTML_RAW_TEXT_TAGS = new Set(["script", "style", "pre", "textarea"]);

function readHtmlTag(source, start) {
  const length = source.length;
  let index = start + 1;
  let closing = false;
  if (source[index] === "/") {
    closing = true;
    index += 1;
  }
  let name = "";
  while (index < length && /[A-Za-z0-9:_-]/.test(source[index])) {
    name += source[index];
    index += 1;
  }
  if (!name) name = "!";
  let cursor = index;
  let quote = "";
  while (cursor < length) {
    const ch = source[cursor];
    if (quote) {
      if (ch === quote) quote = "";
      cursor += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cursor += 1;
      continue;
    }
    if (ch === ">") {
      cursor += 1;
      return { name: name.toLowerCase(), closing: closing, text: source.slice(start, cursor), end: cursor };
    }
    cursor += 1;
  }
  throw new Error("HTML 标签未闭合（位置 " + start + "）");
}

function findHtmlRawTextEnd(source, from, tagName) {
  const lower = source.toLowerCase();
  const needle = "</" + tagName;
  const found = lower.indexOf(needle, from);
  if (found < 0) throw new Error("HTML " + tagName + " 标签未闭合");
  return found;
}

function scanHtmlQuoted(text, start) {
  const quote = text[start];
  let index = start + 1;
  while (index < text.length) {
    if (text[index] === quote) return index + 1;
    index += 1;
  }
  return text.length;
}

function minifyHtmlTagText(tagText) {
  let output = "";
  let index = 0;
  let pending = false;
  while (index < tagText.length) {
    const ch = tagText[index];
    if (ch === '"' || ch === "'") {
      const end = scanHtmlQuoted(tagText, index);
      if (pending && output.length > 0 && !output.endsWith("=")) output += " ";
      pending = false;
      output += tagText.slice(index, end);
      index = end;
      continue;
    }
    if (isWhitespace(ch)) {
      pending = true;
      index += 1;
      continue;
    }
    if (ch === "=") {
      output = output.replace(/\s+$/, "");
      output += "=";
      pending = false;
      index += 1;
      continue;
    }
    if (pending && output.length > 0) output += " ";
    pending = false;
    output += ch;
    index += 1;
  }
  output = output.replace(/\s+\/>$/, "/>").replace(/\s+>$/, ">");
  return output;
}

export function minifyHtml(source) {
  if (typeof source !== "string") throw new TypeError("minifyHtml 需要字符串");
  const length = source.length;
  const parts = [];
  let index = 0;
  while (index < length) {
    if (source.startsWith("<!--", index)) {
      const end = source.indexOf("-->", index + 4);
      if (end < 0) throw new Error("HTML 注释未闭合（位置 " + index + "）");
      parts.push({ type: "comment" });
      index = end + 3;
      continue;
    }
    if (source[index] === "<") {
      const tag = readHtmlTag(source, index);
      parts.push({ type: "tag", name: tag.name, closing: tag.closing, text: minifyHtmlTagText(tag.text) });
      index = tag.end;
      if (!tag.closing && HTML_RAW_TEXT_TAGS.has(tag.name)) {
        const end = findHtmlRawTextEnd(source, index, tag.name);
        if (end > index) parts.push({ type: "rawtext", text: source.slice(index, end) });
        index = end;
      }
      continue;
    }
    const next = source.indexOf("<", index);
    const end = next < 0 ? length : next;
    parts.push({ type: "text", text: source.slice(index, end) });
    index = end;
  }

  let output = "";
  let pendingSpace = false;
  let lastTag = null;
  let lastText = false;

  function appendSpace() {
    if (output && !output.endsWith(" ")) output += " ";
  }

  function flushSpace(nextTag) {
    if (!pendingSpace) return;
    pendingSpace = false;
    if (!output) return;
    if (lastText) {
      appendSpace();
      return;
    }
    const prevInline = lastTag && HTML_INLINE_TAGS.has(lastTag);
    const nextInline = nextTag && HTML_INLINE_TAGS.has(nextTag);
    if (prevInline && nextInline) appendSpace();
  }

  for (const part of parts) {
    if (part.type === "comment") continue;
    if (part.type === "text") {
      if (!part.text.trim()) {
        pendingSpace = true;
        continue;
      }
      // 文本节点原样保留（含内部空白），避免影响 white-space: pre 等场景。
      if (pendingSpace) {
        if (lastText || (lastTag && HTML_INLINE_TAGS.has(lastTag))) appendSpace();
        pendingSpace = false;
      }
      output += part.text;
      lastText = true;
      lastTag = null;
      continue;
    }
    if (part.type === "rawtext") {
      flushSpace(null);
      output += part.text;
      lastText = Boolean(part.text.trim());
      lastTag = null;
      continue;
    }
    flushSpace(part.name);
    output += part.text;
    lastText = false;
    lastTag = part.name;
  }

  return output.trim();
}

